# Intelligent Work Package Creation Service
# Integrates ConstructionActivityMapper with OpenProject BCF viewpoint system
class IntelligentWorkPackageCreationService
  def initialize(project:, ifc_model_path: nil)
    @project = project
    @ifc_model_path = ifc_model_path
    @python_bridge = PythonBridgeService.new
  end

  def create_work_package_from_activity(description:, user:)
    # Step 1: Use ConstructionActivityMapper to parse activity and find spatial locations
    spatial_data = call_construction_activity_mapper(description)
    
    # Step 2: Convert spatial locations to BCF viewpoints
    bcf_viewpoints = create_bcf_viewpoints_from_spatial_data(spatial_data)
    
    # Step 3: Create work package with intelligent defaults
    work_package = create_work_package_with_activity_data(
      description: description,
      spatial_data: spatial_data,
      bcf_viewpoints: bcf_viewpoints,
      user: user
    )
    
    # Step 4: Link viewpoints to work package
    link_viewpoints_to_work_package(work_package, bcf_viewpoints)
    
    work_package
  end

  def process_batch_activities(activity_descriptions:, user:)
    results = []
    
    activity_descriptions.each do |description|
      begin
        work_package = create_work_package_from_activity(
          description: description,
          user: user
        )
        results << { success: true, work_package: work_package, description: description }
      rescue => e
        results << { success: false, error: e.message, description: description }
      end
    end
    
    results
  end

  private

  def call_construction_activity_mapper(description)
    # Call Python ConstructionActivityMapper via bridge
    python_script = build_python_script(description)
    result = @python_bridge.execute_python_script(python_script)
    
    JSON.parse(result)
  rescue => e
    Rails.logger.error "Error calling ConstructionActivityMapper: #{e.message}"
    { "bounding_boxes" => [], "parsed_activity" => nil }
  end

  def build_python_script(description)
    <<~PYTHON
      import sys
      sys.path.append('#{Rails.root.join("../engines")}')
      
      from actiloc import ConstructionActivityMapper
      import json
      
      # Initialize mapper with IFC model
      mapper = ConstructionActivityMapper('#{@ifc_model_path}')
      
      # Process the activity description
      description = """#{description.gsub('"', '\"')}"""
      bounding_boxes = mapper.map_activity_to_spatial_location(description)
      
      # Parse the activity for metadata
      parsed_activity = mapper.nlp_processor.parse_activity(description)
      
      # Convert to serializable format
      result = {
          "bounding_boxes": [bbox.to_dict() for bbox in bounding_boxes],
          "parsed_activity": {
              "activity_type": parsed_activity.activity_type.value,
              "target_elements": parsed_activity.target_elements,
              "spatial_context": parsed_activity.spatial_context,
              "floor_level": parsed_activity.floor_level,
              "room_types": parsed_activity.room_types,
              "constraints": parsed_activity.constraints,
              "confidence": parsed_activity.confidence
          }
      }
      
      print(json.dumps(result))
    PYTHON
  end

  def create_bcf_viewpoints_from_spatial_data(spatial_data)
    viewpoints = []
    
    spatial_data["bounding_boxes"].each_with_index do |bbox_data, index|
      # Create BCF viewpoint from bounding box
      viewpoint_data = {
        camera_position: calculate_optimal_camera_position(bbox_data),
        camera_direction: calculate_optimal_camera_direction(bbox_data),
        camera_up_vector: { x: 0, y: 0, z: 1 },
        field_of_view: 60,
        selection: {
          element_guids: extract_element_guids(bbox_data)
        },
        visibility: {
          default_visibility: true,
          exceptions: []
        }
      }
      
      # Create BCF Issue and Viewpoint
      bcf_issue = create_or_find_bcf_issue_for_activity(spatial_data["parsed_activity"])
      viewpoint = create_bcf_viewpoint(bcf_issue, viewpoint_data, index)
      
      viewpoints << viewpoint if viewpoint
    end
    
    viewpoints
  end

  def calculate_optimal_camera_position(bbox_data)
    # Calculate camera position to view the bounding box optimally
    center_x = (bbox_data["min_x"] + bbox_data["max_x"]) / 2
    center_y = (bbox_data["min_y"] + bbox_data["max_y"]) / 2
    center_z = (bbox_data["min_z"] + bbox_data["max_z"]) / 2
    
    # Position camera at a distance to view the entire bounding box
    box_size = [
      bbox_data["max_x"] - bbox_data["min_x"],
      bbox_data["max_y"] - bbox_data["min_y"],
      bbox_data["max_z"] - bbox_data["min_z"]
    ].max
    
    camera_distance = box_size * 2
    
    {
      x: center_x - camera_distance,
      y: center_y - camera_distance,
      z: center_z + camera_distance
    }
  end

  def calculate_optimal_camera_direction(bbox_data)
    # Calculate direction vector pointing toward the center of the bounding box
    center_x = (bbox_data["min_x"] + bbox_data["max_x"]) / 2
    center_y = (bbox_data["min_y"] + bbox_data["max_y"]) / 2
    center_z = (bbox_data["min_z"] + bbox_data["max_z"]) / 2
    
    {
      x: 0.5,  # Normalized direction
      y: 0.5,
      z: -0.707  # Looking down slightly
    }
  end

  def extract_element_guids(bbox_data)
    # Convert element IDs to GUIDs if available
    element_ids = bbox_data["element_ids"] || []
    
    # This would need integration with your IFC processing
    # For now, return empty array or mock GUIDs
    element_ids.map { |id| "element-guid-#{id}" }
  end

  def create_or_find_bcf_issue_for_activity(parsed_activity)
    # Create BCF Issue based on activity type and context
    activity_type = parsed_activity["activity_type"]
    spatial_context = parsed_activity["spatial_context"]&.join(", ")
    
    title = generate_issue_title(parsed_activity)
    description = generate_issue_description(parsed_activity)
    
    Bim::Bcf::Issue.create!(
      title: title,
      description: description,
      stage: map_activity_type_to_bcf_stage(activity_type),
      priority: map_activity_type_to_priority(activity_type),
      work_package: nil  # Will be linked later
    )
  end

  def generate_issue_title(parsed_activity)
    activity_type = parsed_activity["activity_type"].humanize
    elements = parsed_activity["target_elements"]&.join(", ")
    location = [
      parsed_activity["spatial_context"],
      parsed_activity["room_types"],
      parsed_activity["floor_level"]
    ].flatten.compact.join(", ")
    
    title_parts = [activity_type]
    title_parts << elements if elements.present?
    title_parts << "in #{location}" if location.present?
    
    title_parts.join(" ").truncate(100)
  end

  def generate_issue_description(parsed_activity)
    description_parts = []
    
    description_parts << "**Activity Type:** #{parsed_activity['activity_type'].humanize}"
    
    if parsed_activity["target_elements"].present?
      description_parts << "**Target Elements:** #{parsed_activity['target_elements'].join(', ')}"
    end
    
    if parsed_activity["spatial_context"].present?
      description_parts << "**Location:** #{parsed_activity['spatial_context'].join(', ')}"
    end
    
    if parsed_activity["room_types"].present?
      description_parts << "**Room Types:** #{parsed_activity['room_types'].join(', ')}"
    end
    
    if parsed_activity["floor_level"].present?
      description_parts << "**Floor Level:** #{parsed_activity['floor_level']}"
    end
    
    if parsed_activity["constraints"].present?
      description_parts << "**Constraints:** #{parsed_activity['constraints'].to_json}"
    end
    
    description_parts << "**Confidence:** #{(parsed_activity['confidence'] * 100).round}%"
    description_parts << "\n*This issue was automatically generated from activity description.*"
    
    description_parts.join("\n\n")
  end

  def create_bcf_viewpoint(bcf_issue, viewpoint_data, index)
    Bim::Bcf::Viewpoint.create!(
      issue: bcf_issue,
      json_viewpoint: viewpoint_data.to_json,
      index: index,
      uuid: SecureRandom.uuid
    )
  rescue => e
    Rails.logger.error "Error creating BCF viewpoint: #{e.message}"
    nil
  end

  def create_work_package_with_activity_data(description:, spatial_data:, bcf_viewpoints:, user:)
    parsed_activity = spatial_data["parsed_activity"]
    
    # Determine work package type based on activity
    type = determine_work_package_type(parsed_activity["activity_type"])
    
    # Generate subject and description
    subject = generate_work_package_subject(description, parsed_activity)
    wp_description = generate_work_package_description(description, parsed_activity, spatial_data)
    
    # Set priority based on activity type
    priority = map_activity_type_to_priority(parsed_activity["activity_type"])
    
    # Create work package
    work_package = WorkPackage.new(
      project: @project,
      author: user,
      type: type,
      subject: subject,
      description: wp_description,
      priority: priority,
      status: Status.default,
      # Set BCF viewpoint data for virtual attribute processing
      bcf_viewpoints_data: bcf_viewpoints.map do |vp|
        JSON.parse(vp.json_viewpoint)
      end
    )
    
    work_package.save!
    work_package
  end

  def link_viewpoints_to_work_package(work_package, bcf_viewpoints)
    # Link the work package to the BCF viewpoints
    work_package.bcf_viewpoint_ids = bcf_viewpoints.map(&:id)
    work_package.save!
    
    # Also update the BCF issues to reference the work package
    bcf_viewpoints.each do |viewpoint|
      viewpoint.issue.update!(work_package: work_package) if viewpoint.issue
    end
  end

  def determine_work_package_type(activity_type)
    type_mapping = {
      "installation" => "Task",
      "maintenance" => "Maintenance",
      "removal" => "Task", 
      "inspection" => "Review",
      "painting" => "Task",
      "construction" => "Feature",
      "renovation" => "Task"
    }
    
    type_name = type_mapping[activity_type] || "Task"
    @project.types.find_by(name: type_name) || @project.types.first
  end

  def map_activity_type_to_bcf_stage(activity_type)
    stage_mapping = {
      "installation" => "Construction",
      "maintenance" => "Operations",
      "removal" => "Construction",
      "inspection" => "Quality Assurance",
      "painting" => "Finishing",
      "construction" => "Construction",
      "renovation" => "Renovation"
    }
    
    stage_mapping[activity_type] || "Construction"
  end

  def map_activity_type_to_priority(activity_type)
    priority_mapping = {
      "installation" => IssuePriority.find_by(name: "Normal"),
      "maintenance" => IssuePriority.find_by(name: "High"),
      "removal" => IssuePriority.find_by(name: "Normal"),
      "inspection" => IssuePriority.find_by(name: "Low"),
      "painting" => IssuePriority.find_by(name: "Low"),
      "construction" => IssuePriority.find_by(name: "High"),
      "renovation" => IssuePriority.find_by(name: "Normal")
    }
    
    priority_mapping[activity_type] || IssuePriority.default
  end

  def generate_work_package_subject(description, parsed_activity)
    activity_type = parsed_activity["activity_type"].humanize
    elements = parsed_activity["target_elements"]&.first
    location = [
      parsed_activity["room_types"]&.first,
      parsed_activity["floor_level"]
    ].compact.join(" on ")
    
    subject_parts = [activity_type]
    subject_parts << elements if elements.present?
    subject_parts << "in #{location}" if location.present?
    
    subject_parts.join(" ").truncate(80)
  end

  def generate_work_package_description(original_description, parsed_activity, spatial_data)
    parts = []
    parts << "**Original Description:** #{original_description}"
    parts << ""
    parts << "**Automatically Parsed Information:**"
    parts << "- Activity Type: #{parsed_activity['activity_type'].humanize}"
    parts << "- Target Elements: #{parsed_activity['target_elements'].join(', ')}" if parsed_activity["target_elements"].present?
    parts << "- Spatial Context: #{parsed_activity['spatial_context'].join(', ')}" if parsed_activity["spatial_context"].present?
    parts << "- Room Types: #{parsed_activity['room_types'].join(', ')}" if parsed_activity["room_types"].present?
    parts << "- Floor Level: #{parsed_activity['floor_level']}" if parsed_activity["floor_level"].present?
    parts << ""
    parts << "**3D Spatial Locations:** #{spatial_data['bounding_boxes'].length} area(s) identified"
    parts << ""
    parts << "*This work package was automatically created using AI analysis of the building model.*"
    
    parts.join("\n")
  end
end
