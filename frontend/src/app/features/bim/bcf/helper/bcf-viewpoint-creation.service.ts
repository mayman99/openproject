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

import { Injectable, Injector } from '@angular/core';
import { BcfApiService } from 'core-app/features/bim/bcf/api/bcf-api.service';
import { ViewerBridgeService } from 'core-app/features/bim/bcf/bcf-viewer-bridge/viewer-bridge.service';
import { Observable, of, throwError } from 'rxjs';
import { switchMap, catchError } from 'rxjs/operators';
import { CreateBcfViewpointData, BcfTopic } from 'core-app/features/bim/bcf/api/bcf-api.model';
import { WorkPackageResource } from 'core-app/features/hal/resources/work-package-resource';
import { ToastService } from 'core-app/shared/components/toaster/toast.service';
import { I18nService } from 'core-app/core/i18n/i18n.service';
import { InjectField } from 'core-app/shared/helpers/angular/inject-field.decorator';
import { HalResource } from 'core-app/features/hal/resources/hal-resource';
import idFromLink from 'core-app/features/hal/helpers/id-from-link';

export interface ViewpointCreationResult {
  viewpoint: CreateBcfViewpointData;
  viewpointId: number;
}

@Injectable({ providedIn: 'root' })
export class BcfViewpointCreationService {
  @InjectField() private readonly toastService:ToastService;
  @InjectField() private readonly i18n:I18nService;

  constructor(
    private readonly injector:Injector,
    private readonly bcfApiService:BcfApiService,
    private readonly viewerBridgeService:ViewerBridgeService,
  ) {}

  /**
   * Capture the current viewer state and create a BCF viewpoint
   * This requires an existing BCF topic/issue to attach the viewpoint to
   */
  createViewpointFromCurrentView(workPackage:WorkPackageResource):Observable<ViewpointCreationResult> {
    if (!this.viewerBridgeService.viewerVisible()) {
      this.toastService.addError(this.i18n.t('js.bcf.no_viewer_available'));
      return throwError('No viewer available');
    }

    // First, ensure we have a BCF issue for this work package
    return this.ensureBcfIssue(workPackage).pipe(
      switchMap((bcfTopic) => this.createViewpointForTopic(bcfTopic)),
      catchError((error) => {
        this.toastService.addError(this.i18n.t('js.bcf.viewpoint_creation_failed'));
        return throwError(error);
      }),
    );
  }

  /**
   * Create a viewpoint for an existing BCF topic
   */
  private createViewpointForTopic(bcfTopic:BcfTopic):Observable<ViewpointCreationResult> {
    return this.viewerBridgeService.getViewpoint$().pipe(
      switchMap((viewpointData) => {
        const projectId = bcfTopic.project_id;
        const topicId = bcfTopic.guid;

        return this.bcfApiService.projects
          .id(projectId)
          .topics
          .id(topicId)
          .viewpoints
          .post(viewpointData)
          .pipe(
            switchMap((createdViewpoint) => {
              // The backend should return the created viewpoint with an ID
              // We need to extract the numeric ID for the work package association
              return this.extractViewpointId(createdViewpoint).pipe(
                switchMap((viewpointId) => of({
                  viewpoint: createdViewpoint,
                  viewpointId,
                })),
              );
            }),
          );
      }),
    );
  }

  /**
   * Ensure the work package has an associated BCF issue/topic
   * If not, convert it to BCF first
   */
  private ensureBcfIssue(workPackage:WorkPackageResource):Observable<BcfTopic> {
    // Check if work package already has a BCF issue
    if (workPackage.bcfTopic) {
      // Work package already has a BCF topic, use it directly
      const projectId = idFromLink((workPackage.project as HalResource).href);
      const topicId = workPackage.bcfTopic.guid;
      
      return this.bcfApiService.projects
        .id(projectId)
        .topics
        .id(topicId)
        .get();
    }

    // Work package doesn't have a BCF issue, convert it first
    return this.convertWorkPackageToBcf(workPackage);
  }

  /**
   * Convert a work package to BCF by calling the convertBCF link
   */
  private convertWorkPackageToBcf(workPackage:WorkPackageResource):Observable<BcfTopic> {
    if (!workPackage.convertBCF) {
      return throwError('Work package cannot be converted to BCF');
    }

    // Call the convertBCF link to create a BCF topic
    return workPackage.convertBCF().pipe(
      switchMap(() => {
        // After conversion, refetch the work package to get the BCF topic
        return workPackage.reload().pipe(
          switchMap((reloadedWp) => {
            if (!reloadedWp.bcfTopic) {
              return throwError('BCF conversion failed');
            }

            const projectId = idFromLink((reloadedWp.project as HalResource).href);
            const topicId = reloadedWp.bcfTopic.guid;
            
            return this.bcfApiService.projects
              .id(projectId)
              .topics
              .id(topicId)
              .get();
          }),
        );
      }),
    );
  }

  /**
   * Extract the numeric viewpoint ID from the created viewpoint response
   * This is needed for the work package association
   */
  private extractViewpointId(viewpoint:CreateBcfViewpointData):Observable<number> {
    // The viewpoint should have been created with an ID
    // We need to get the numeric ID for the database association
    
    // If the response includes a database ID, use it
    if ('id' in viewpoint && viewpoint.id) {
      return of(Number(viewpoint.id));
    }

    // Otherwise, we might need to look it up by GUID
    // This is a fallback - ideally the creation response should include the ID
    return throwError('Could not determine viewpoint ID from creation response');
  }

  /**
   * Check if viewpoint creation is currently possible
   */
  canCreateViewpoint():boolean {
    return this.viewerBridgeService.viewerVisible();
  }
}
