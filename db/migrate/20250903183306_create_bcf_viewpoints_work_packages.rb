# frozen_string_literal: true

class CreateBcfViewpointsWorkPackages < ActiveRecord::Migration[8.0]
  def change
    create_table :bcf_viewpoints_work_packages, id: false do |t|
      t.references :work_package, null: false, foreign_key: true, index: false
      t.references :bcf_viewpoint, null: false, foreign_key: { to_table: :bcf_viewpoints }
      t.timestamps
    end

    add_index :bcf_viewpoints_work_packages,
              [:work_package_id, :bcf_viewpoint_id],
              unique: true,
              name: 'index_wp_bcf_viewpoint_on_wp_id_and_viewpoint_id'
  end
end
