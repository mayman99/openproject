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

RSpec.describe "BCF Viewpoint Creation Backend", with_bim: true, type: :request do
  include API::V3::Utilities::PathHelper
  let(:user) { create(:admin) }
  let(:project) { create(:project, enabled_module_names: %w[bim work_package_tracking]) }
  let(:work_package) { create(:work_package, project:) }

  before do
    allow(User).to receive(:current).and_return(user)
  end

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

  describe "WorkPackage#bcf_viewpoints_data virtual attribute" do
    it "processes viewpoint data after save" do
      work_package.bcf_viewpoints_data = [viewpoint_data]
      work_package.save!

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

    it "handles multiple viewpoints" do
      viewpoint_data_2 = viewpoint_data.dup
      viewpoint_data_2["components"]["selection"] = [
        { "ifc_guid" => "456e7890-e89b-12d3-a456-426614174000" }
      ]

      work_package.bcf_viewpoints_data = [viewpoint_data, viewpoint_data_2]
      work_package.save!

      expect(work_package.bcf_viewpoints.count).to eq(2)
      guids = work_package.bcf_viewpoints.map do |vp|
        vp.json_viewpoint["components"]["selection"].first["ifc_guid"]
      end
      expect(guids).to contain_exactly(
        "123e4567-e89b-12d3-a456-426614174000",
        "456e7890-e89b-12d3-a456-426614174000"
      )
    end

    it "handles empty viewpoint data gracefully" do
      work_package.bcf_viewpoints_data = []
      work_package.save!

      expect(work_package.bcf_viewpoints.count).to eq(0)
    end

    it "clears the data after processing" do
      work_package.bcf_viewpoints_data = [viewpoint_data]
      work_package.save!

      # Data should be cleared after processing
      expect(work_package.bcf_viewpoints_data).to be_nil
    end
  end

  describe "API integration" do
    it "accepts bcf_viewpoints_data in work package creation" do
      post "/api/v3/work_packages", 
           params: {
             subject: "Test work package with viewpoint",
             project: { href: "/api/v3/projects/#{project.id}" },
             type: { href: "/api/v3/types/#{project.types.first.id}" },
             bcf_viewpoints_data: [viewpoint_data]
           }.to_json,
           headers: { 
             "Content-Type" => "application/json",
             "Authorization" => "Basic #{ActionController::HttpAuthentication::Basic.encode_credentials(user.login, 'admin')}"
           }

      expect(response).to have_http_status(:created)
      
      work_package = WorkPackage.last
      expect(work_package.subject).to eq("Test work package with viewpoint")
      expect(work_package.bcf_viewpoints.count).to eq(1)
    end
  end
end
