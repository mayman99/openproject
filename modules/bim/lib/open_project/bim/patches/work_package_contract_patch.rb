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

module OpenProject::Bim::Patches::WorkPackageContractPatch
  def self.included(base)
    base.class_eval do
      attribute :bcf_viewpoint_ids do
        validate_bcf_viewpoint_ids_exist
        validate_bcf_viewpoint_ids_visible
      end

      private

      def validate_bcf_viewpoint_ids_exist
        return unless model.bcf_viewpoint_ids.present?

        existing_ids = ::Bim::Bcf::Viewpoint.where(id: model.bcf_viewpoint_ids).pluck(:id)
        missing_ids = model.bcf_viewpoint_ids - existing_ids

        if missing_ids.any?
          errors.add(:bcf_viewpoint_ids, :not_found, ids: missing_ids.join(', '))
        end
      end

      def validate_bcf_viewpoint_ids_visible
        return unless model.bcf_viewpoint_ids.present? && user.present?

        viewpoints = ::Bim::Bcf::Viewpoint.includes(issue: :work_package)
                                          .where(id: model.bcf_viewpoint_ids)

        viewpoints.each do |viewpoint|
          project = viewpoint.issue&.work_package&.project || model.project
          unless user.allowed_in_project?(:view_linked_issues, project)
            errors.add(:bcf_viewpoint_ids, :not_visible, id: viewpoint.id)
            break
          end
        end
      end
    end
  end
end
