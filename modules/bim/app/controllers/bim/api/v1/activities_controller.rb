module Bim
  module Api
    module V1
      class ActivitiesController < ApplicationController
        before_action :require_login
        before_action :find_project_by_project_id
        before_action :authorize_global

        def create_from_activity
          description = params[:description]
          ifc_model_path = params[:ifc_model_path] || find_project_ifc_model

          if description.blank?
            render json: { error: "Activity description is required" }, status: :bad_request
            return
          end

          begin
            service = IntelligentWorkPackageCreationService.new(
              project: @project,
              ifc_model_path: ifc_model_path
            )

            work_package = service.create_work_package_from_activity(
              description: description,
              user: current_user
            )

            render json: {
              success: true,
              work_package: {
                id: work_package.id,
                subject: work_package.subject,
                description: work_package.description,
                bcf_viewpoint_count: work_package.bcf_viewpoints.count
              }
            }, status: :created

          rescue => e
            Rails.logger.error "Error creating work package from activity: #{e.message}"
            render json: { 
              error: "Failed to create work package from activity", 
              details: e.message 
            }, status: :internal_server_error
          end
        end

        def create_batch_from_activities
          descriptions = params[:descriptions]
          ifc_model_path = params[:ifc_model_path] || find_project_ifc_model

          if descriptions.blank? || !descriptions.is_a?(Array)
            render json: { error: "Array of activity descriptions is required" }, status: :bad_request
            return
          end

          begin
            service = IntelligentWorkPackageCreationService.new(
              project: @project,
              ifc_model_path: ifc_model_path
            )

            results = service.process_batch_activities(
              activity_descriptions: descriptions,
              user: current_user
            )

            success_count = results.count { |r| r[:success] }
            error_count = results.count { |r| !r[:success] }

            render json: {
              success: true,
              total_processed: results.length,
              successful: success_count,
              failed: error_count,
              results: results.map do |result|
                if result[:success]
                  {
                    success: true,
                    description: result[:description],
                    work_package: {
                      id: result[:work_package].id,
                      subject: result[:work_package].subject
                    }
                  }
                else
                  {
                    success: false,
                    description: result[:description],
                    error: result[:error]
                  }
                end
              end
            }, status: :created

          rescue => e
            Rails.logger.error "Error processing batch activities: #{e.message}"
            render json: { 
              error: "Failed to process batch activities", 
              details: e.message 
            }, status: :internal_server_error
          end
        end

        def test_python_connection
          begin
            bridge = PythonBridgeService.new
            result = bridge.test_connection
            
            render json: {
              success: result.include?("SUCCESS"),
              message: result
            }
          rescue => e
            render json: {
              success: false,
              error: e.message
            }, status: :internal_server_error
          end
        end

        private

        def find_project_ifc_model
          # Find the most recent IFC model for this project
          # This is a placeholder - implement based on your IFC file storage
          Rails.root.join("tmp", "ifc_models", "#{@project.id}", "model.ifc").to_s
        end

        def authorize_global
          deny_access unless User.current.allowed_to_globally?(:manage_bcf)
        end
      end
    end
  end
end
