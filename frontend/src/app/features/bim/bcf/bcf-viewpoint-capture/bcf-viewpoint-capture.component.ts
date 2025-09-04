//-- copyright
// OpenProject is an open source project management software.
// Copyright (C) the OpenProject GmbH
//
// This program is free software; you can redistribute it and/or
// modify it under the terms of the GNU General Public License version 3.
//
// OpenProject is a fork of ChiliProject, which is a fork of Redmine. The copyright follows:
// Copyright (C) 2006-2013 Jean-Philippe Lang
// Copyright (C) 2010-2013 the ChiliProject Team
//
// This program is free software; you can redistribute it and/or
// modify it under the terms of the GNU General Public License
// as published by the Free Software Foundation; either version 2
// of the License, or (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with this program; if not, write to the Free Software
// Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA  02110-1301, USA.
//
// See COPYRIGHT and LICENSE files for more details.
//++

import {
  ChangeDetectorRef,
  Component,
  Injector,
  Input,
  OnInit,
} from '@angular/core';
import { I18nService } from 'core-app/core/i18n/i18n.service';
import { BcfViewpointCreationService } from 'core-app/features/bim/bcf/helper/bcf-viewpoint-creation.service';
import { ViewerBridgeService } from 'core-app/features/bim/bcf/bcf-viewer-bridge/viewer-bridge.service';
import { WorkPackageResource } from 'core-app/features/hal/resources/work-package-resource';
import { EditForm } from 'core-app/shared/components/fields/edit/edit-form/edit-form';
import { WorkPackageInlineCreateService } from 'core-app/features/work-packages/components/wp-inline-create/wp-inline-create.service';
import { UntilDestroyedMixin } from 'core-app/shared/helpers/angular/until-destroyed.mixin';
import { switchMap } from 'rxjs/operators';
import { CreateBcfViewpointData } from 'core-app/features/bim/bcf/api/bcf-api.model';

interface CapturedViewpoint {
  id: string;
  data: CreateBcfViewpointData;
  snapshot?: string;
  dbId?: number;
}

@Component({
  selector: 'bcf-viewpoint-capture',
  template: `
    <div class="bcf-viewpoint-capture">
      <div class="bcf-viewpoint-capture--header">
        <h4 class="bcf-viewpoint-capture--title">
          {{ text.captureViewpoint }}
        </h4>
        <p class="bcf-viewpoint-capture--description">
          {{ text.captureDescription }}
        </p>
      </div>

      <div class="bcf-viewpoint-capture--actions">
        <button
          type="button"
          class="button -primary"
          [disabled]="!canCapture || isCapturing"
          (click)="captureCurrentView()"
          [attr.aria-label]="text.captureViewpoint"
        >
          <span class="button--icon icon-camera" *ngIf="!isCapturing"></span>
          <span class="button--icon icon-loading" *ngIf="isCapturing"></span>
          <span class="button--text">{{ text.captureViewpoint }}</span>
        </button>

        <button
          type="button"
          class="button"
          (click)="cancel()"
          [attr.aria-label]="text.cancel"
        >
          <span class="button--text">{{ text.cancel }}</span>
        </button>
      </div>

      <div class="bcf-viewpoint-capture--captured" *ngIf="capturedViewpoints.length > 0">
        <h5>{{ text.capturedViewpoints }}</h5>
        <div class="bcf-viewpoint-list">
          <div
            class="bcf-viewpoint-item"
            *ngFor="let viewpoint of capturedViewpoints; trackBy: trackViewpoint"
          >
            <div class="bcf-viewpoint-item--thumbnail" *ngIf="viewpoint.snapshot">
              <img [src]="viewpoint.snapshot" [alt]="text.viewpointThumbnail" />
            </div>
            <div class="bcf-viewpoint-item--info">
              <span class="bcf-viewpoint-item--title">
                {{ text.viewpointCaptured }}
              </span>
              <span class="bcf-viewpoint-item--time">
                {{ viewpoint.data.guid }}
              </span>
            </div>
            <button
              type="button"
              class="bcf-viewpoint-item--remove button -link"
              (click)="removeViewpoint(viewpoint.id)"
              [attr.aria-label]="text.removeViewpoint"
            >
              <span class="icon icon-delete"></span>
            </button>
          </div>
        </div>
      </div>

      <div class="bcf-viewpoint-capture--empty" *ngIf="capturedViewpoints.length === 0 && !canCapture">
        <span class="icon icon-info"></span>
        <p>{{ text.noViewerAvailable }}</p>
      </div>
    </div>
  `,
  styleUrls: ['./bcf-viewpoint-capture.component.sass'],
  standalone: false,
})
export class BcfViewpointCaptureComponent extends UntilDestroyedMixin implements OnInit {
  @Input() workPackage:WorkPackageResource|null = null;
  @Input() editForm:EditForm|null = null;

  public capturedViewpoints:CapturedViewpoint[] = [];
  public isCapturing = false;
  public canCapture = false;

  public text = {
    captureViewpoint: this.i18n.t('js.bcf.capture_viewpoint'),
    captureDescription: this.i18n.t('js.bcf.capture_viewpoint_description'),
    capturedViewpoints: this.i18n.t('js.bcf.captured_viewpoints'),
    viewpointCaptured: this.i18n.t('js.bcf.viewpoint_captured'),
    viewpointThumbnail: this.i18n.t('js.bcf.viewpoint_thumbnail'),
    removeViewpoint: this.i18n.t('js.bcf.remove_viewpoint'),
    cancel: this.i18n.t('js.button_cancel'),
    noViewerAvailable: this.i18n.t('js.bcf.no_viewer_available'),
  };

  constructor(
    readonly injector:Injector,
    private readonly i18n:I18nService,
    private readonly cdRef:ChangeDetectorRef,
    private readonly bcfViewpointCreation:BcfViewpointCreationService,
    private readonly viewerBridge:ViewerBridgeService,
    private readonly wpInlineCreate:WorkPackageInlineCreateService,
  ) {
    super();
  }

  ngOnInit():void {
    this.updateCaptureCapability();

    // Listen for viewer availability changes
    this.viewerBridge.viewerVisible$
      .pipe(this.untilDestroyed())
      .subscribe(() => {
        this.updateCaptureCapability();
        this.cdRef.detectChanges();
      });
  }

  captureCurrentView():void {
    if (!this.canCapture || this.isCapturing) {
      return;
    }

    this.isCapturing = true;

    this.viewerBridge.getViewpoint$()
      .pipe(this.untilDestroyed())
      .subscribe({
        next: (viewpointData) => {
          const captured:CapturedViewpoint = {
            id: this.generateId(),
            data: viewpointData,
            snapshot: viewpointData.snapshot?.snapshot_data,
          };

          this.capturedViewpoints.push(captured);
          this.updateWorkPackageViewpoints();
          this.isCapturing = false;
          this.cdRef.detectChanges();
        },
        error: () => {
          this.isCapturing = false;
          this.cdRef.detectChanges();
        },
      });
  }

  removeViewpoint(id:string):void {
    this.capturedViewpoints = this.capturedViewpoints.filter((vp) => vp.id !== id);
    this.updateWorkPackageViewpoints();
    this.cdRef.detectChanges();
  }

  cancel():void {
    this.wpInlineCreate.newInlineWorkPackageReferenced.next('');
  }

  trackViewpoint(index:number, viewpoint:CapturedViewpoint):string {
    return viewpoint.id;
  }

  private updateCaptureCapability():void {
    this.canCapture = this.bcfViewpointCreation.canCreateViewpoint();
  }

  private updateWorkPackageViewpoints():void {
    if (!this.editForm) {
      return;
    }

    // Store the captured viewpoint data temporarily
    // These will be converted to real viewpoints when the work package is saved
    const viewpointData = this.capturedViewpoints.map((vp) => vp.data);
    this.editForm.change.setValue('bcf_viewpoints_data', viewpointData);
  }

  private generateId():string {
    return `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}
