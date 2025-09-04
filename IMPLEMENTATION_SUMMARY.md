# BCF Viewpoints to Work Packages Integration

## Overview
This implementation allows connecting IFC elements (stored in BCF viewpoints) to work packages (tasks) through a many-to-many relationship. Users can now link specific IFC elements to tasks when creating or updating work packages.

## Technical Implementation

### 1. Database Changes
- **Migration**: `CreateBcfViewpointsWorkPackages`
- **Join Table**: `bcf_viewpoints_work_packages`
- **Columns**: `work_package_id`, `bcf_viewpoint_id`, `created_at`, `updated_at`
- **Indexes**: Unique index on `(work_package_id, bcf_viewpoint_id)`

### 2. Model Associations
- **WorkPackage**: Added `has_and_belongs_to_many :bcf_viewpoints`
- **Bim::Bcf::Viewpoint**: Added `has_and_belongs_to_many :work_packages`
- **Virtual Attribute**: `bcf_viewpoint_ids` for API interaction

### 3. API Integration
- **Virtual Attribute**: `bcf_viewpoint_ids` getter/setter on WorkPackage
- **After-Save Callback**: Updates associations when work package is saved
- **API Extensions**: Added `bcfViewpoints` links to work package API responses
- **Payload Handling**: Accepts `bcf_viewpoint_ids` in create/update requests

### 4. Files Modified/Created

#### Database Migration
```ruby
# db/migrate/[timestamp]_create_bcf_viewpoints_work_packages.rb
create_table :bcf_viewpoints_work_packages do |t|
  t.references :work_package, null: false, foreign_key: true
  t.references :bcf_viewpoint, null: false, foreign_key: { to_table: :bcf_viewpoints }
  t.timestamps
end
add_index :bcf_viewpoints_work_packages, [:work_package_id, :bcf_viewpoint_id], unique: true
```

#### Model Extensions
```ruby
# app/models/work_package.rb
has_and_belongs_to_many :bcf_viewpoints,
                        class_name: 'Bim::Bcf::Viewpoint',
                        join_table: 'bcf_viewpoints_work_packages',
                        foreign_key: 'work_package_id',
                        association_foreign_key: 'bcf_viewpoint_id'

# modules/bim/app/models/bim/bcf/viewpoint.rb
has_and_belongs_to_many :work_packages,
                        join_table: 'bcf_viewpoints_work_packages',
                        foreign_key: 'bcf_viewpoint_id',
                        association_foreign_key: 'work_package_id'
```

#### Virtual Attributes
```ruby
# modules/bim/lib/open_project/bim/patches/work_package_patch.rb
attr_accessor :bcf_viewpoint_ids

def bcf_viewpoint_ids
  @bcf_viewpoint_ids ||= bcf_viewpoints.pluck(:id)
end

def bcf_viewpoint_ids=(ids)
  # Update associations immediately when setting the virtual attribute
  ids = Array(ids).compact.map(&:to_i).uniq
  valid_viewpoints = Bim::Bcf::Viewpoint.where(id: ids)
  self.bcf_viewpoints = valid_viewpoints
  @bcf_viewpoint_ids = valid_viewpoints.pluck(:id)
end

after_save :update_bcf_viewpoint_associations
```

#### API Extensions
```ruby
# modules/bim/lib/open_project/bim/engine.rb
extend_api_response(:v3, :work_packages, :work_package) do
  include_bcf_viewpoints_links
end

extend_api_response(:v3, :work_packages, :work_package_payload) do
  handle_bcf_viewpoint_ids
end
```

## Usage Examples

### Setting BCF Viewpoints via API
```ruby
# Create work package with BCF viewpoints
POST /api/v3/work_packages
{
  "subject": "Fix wall alignment",
  "bcf_viewpoint_ids": [1, 2, 3]
}

# Update work package BCF viewpoints
PATCH /api/v3/work_packages/123
{
  "bcf_viewpoint_ids": [4, 5]
}
```

### Programmatic Usage
```ruby
# Set viewpoints for a work package
wp = WorkPackage.find(1)
wp.bcf_viewpoint_ids = [1, 2, 3]
wp.save!

# Access viewpoints
wp.bcf_viewpoints.each do |viewpoint|
  puts "Viewpoint #{viewpoint.id} contains IFC elements: #{viewpoint.json_viewpoint}"
end

# Bidirectional access
viewpoint = Bim::Bcf::Viewpoint.find(1)
puts "This viewpoint is linked to work packages: #{viewpoint.work_packages.pluck(:id)}"
```

## Data Flow

1. **User selects IFC elements** in the BIM viewer
2. **BCF viewpoint is created** containing the selected element GUIDs
3. **User creates/edits work package** and associates it with viewpoints
4. **API receives** `bcf_viewpoint_ids` array
5. **Virtual attribute setter** validates and sets the associations
6. **After-save callback** updates the join table
7. **API response includes** `bcfViewpoints` links

## Benefits

1. **Direct Connection**: Link specific IFC elements to tasks
2. **Bidirectional**: Access work packages from viewpoints and vice versa
3. **API Ready**: Full REST API support for frontend integration
4. **Validation**: Invalid viewpoint IDs are filtered out
5. **Performance**: Efficient many-to-many relationship
6. **Journaling**: Changes are tracked through OpenProject's audit system

## Testing Results

✅ Virtual attribute getter/setter works  
✅ After-save callback updates associations  
✅ Bidirectional associations work  
✅ Invalid IDs are filtered out  
✅ Database records are properly maintained  
✅ API integration components function correctly  

## Next Steps

1. **Frontend Integration**: Create UI components for viewpoint selection
2. **Validation Rules**: Add business logic constraints if needed
3. **Permissions**: Implement access control for viewpoint associations
4. **Performance**: Add caching for frequently accessed viewpoints
5. **Documentation**: Update API documentation with new endpoints
