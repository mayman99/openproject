#-- copyright
# OpenProject is an open source project management software.
# Copyright (C) the OpenProject GmbH
#
# This program is free software; you can redistribute it and/or
# modify it under the terms of the GNU General Public License version 3.
#
# OpenProject is a fork of ChiliProject, which is a fork of Redmine. The copyright follows:
# Copyright (C) 2006-2013 Jean-Philippe Lang
# Copyright (C) 2010-2013 the ChiliProject Team
#
# This program is free software; you can redistribute it and/or
# modify it under the terms of the GNU General Public License
# as published by the Free Software Foundation; either version 2
# of the License, or (at your option) any later version.
#
# This program is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with this program; if not, write to the Free Software
# Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA  02110-1301, USA.
#
# See COPYRIGHT and LICENSE files for more details.
#++

require "spec_helper"

RSpec.describe "BCF Viewpoint Creation Integration", :js, with_bim: true do
  let(:user) { create(:admin) }
  let(:project) { create(:project, enabled_module_names: %w[bim work_package_tracking]) }

  before do
    login_as user
  end

  describe "creating work package with BCF viewpoints" do
    let(:viewpoint_data) do
      {
        "perspective_camera" => {
          "camera_view_point" => { "x" => 0.0, "y" => 0.0, "z" => 0.0 },
          "camera_direction" => { "x" => 1.0, "y" => 0.0, "z" => 0.0 },
          "camera_up_vector" => { "x" => 0.0, "y" => 0.0, "z" => 1.0 },
          "field_of_view" => 90.0
        },
        "components" => {
          "selection" => [
            { "ifc_guid" => "123e4567-e89b-12d3-a456-426614174000" }
          ],
          "visibility" => {
            "default_visibility" => true,
            "exceptions" => []
          }
        }
      }
    end

    it "creates viewpoints when bcf_viewpoints_data is provided" do
      post api_v3_paths.work_packages, 
           params: {
             subject: "Test work package with viewpoint",
             project: { href: api_v3_paths.project(project.id) },
             type: { href: api_v3_paths.type(project.types.first.id) },
             bcf_viewpoints_data: [viewpoint_data]
           }.to_json,
           headers: { "Content-Type" => "application/json" }

      expect(response).to have_http_status(:created)
      
      work_package = WorkPackage.last
      expect(work_package.subject).to eq("Test work package with viewpoint")
      
      # Should have created a BCF issue
      expect(work_package.bcf_issue).to be_present
      
      # Should have created a viewpoint
      expect(work_package.bcf_viewpoints.count).to eq(1)
      
      viewpoint = work_package.bcf_viewpoints.first
      expect(viewpoint.json_viewpoint["perspective_camera"]).to be_present
      expect(viewpoint.json_viewpoint["components"]["selection"]).to include(
        { "ifc_guid" => "123e4567-e89b-12d3-a456-426614174000" }
      )
    end

    it "handles empty bcf_viewpoints_data gracefully" do
      post api_v3_paths.work_packages, 
           params: {
             subject: "Test work package without viewpoint",
             project: { href: api_v3_paths.project(project.id) },
             type: { href: api_v3_paths.type(project.types.first.id) },
             bcf_viewpoints_data: []
           }.to_json,
           headers: { "Content-Type" => "application/json" }

      expect(response).to have_http_status(:created)
      
      work_package = WorkPackage.last
      expect(work_package.subject).to eq("Test work package without viewpoint")
      expect(work_package.bcf_viewpoints.count).to eq(0)
    end
  end

  describe "backend virtual attribute handling" do
    let(:work_package) { create(:work_package, project:) }

    it "processes bcf_viewpoints_data after save" do
      work_package.bcf_viewpoints_data = [viewpoint_data]
      work_package.save!

      expect(work_package.bcf_issue).to be_present
      expect(work_package.bcf_viewpoints.count).to eq(1)
      
      viewpoint = work_package.bcf_viewpoints.first
      expect(viewpoint.json_viewpoint["perspective_camera"]).to be_present
    end
  end
end
