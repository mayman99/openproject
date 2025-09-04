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

module OpenProject::Bim::Patches::WorkPackagePatch
  def self.included(base)
    base.class_eval do
      has_one :bcf_issue, class_name: "::Bim::Bcf::Issue", foreign_key: "work_package_id"

      # Virtual attribute for API to accept BCF viewpoint IDs
      attr_accessor :bcf_viewpoint_ids

      def bcf_issue?
        bcf_issue.present?
      end

      # Getter for bcf_viewpoint_ids that returns current associated viewpoint IDs
      def bcf_viewpoint_ids
        @bcf_viewpoint_ids ||= bcf_viewpoints.pluck(:id) if respond_to?(:bcf_viewpoints)
      end

      # Setter for bcf_viewpoint_ids that updates the association
      def bcf_viewpoint_ids=(ids)
        @bcf_viewpoint_ids = Array(ids).compact.map(&:to_i).reject(&:zero?)
        
        if respond_to?(:bcf_viewpoints) && persisted?
          # Update the association immediately if the work package is saved
          self.bcf_viewpoints = ::Bim::Bcf::Viewpoint.where(id: @bcf_viewpoint_ids)
        end
      end

      # Hook to save bcf_viewpoint_ids after work package is saved
      after_save :update_bcf_viewpoint_associations, if: -> { @bcf_viewpoint_ids.present? }

      private

      def update_bcf_viewpoint_associations
        return unless respond_to?(:bcf_viewpoints) && @bcf_viewpoint_ids.present?

        self.bcf_viewpoints = ::Bim::Bcf::Viewpoint.where(id: @bcf_viewpoint_ids)
        @bcf_viewpoint_ids = nil # Reset after update
      end
    end
  end
end
