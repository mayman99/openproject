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
import { WorkPackageInlineCreateService } from 'core-app/features/work-packages/components/wp-inline-create/wp-inline-create.service';
import { BcfViewpointCaptureComponent } from 'core-app/features/bim/bcf/bcf-viewpoint-capture/bcf-viewpoint-capture.component';
import { BcfViewpointCreationService } from 'core-app/features/bim/bcf/helper/bcf-viewpoint-creation.service';
import { ViewerBridgeService } from 'core-app/features/bim/bcf/bcf-viewer-bridge/viewer-bridge.service';
import { Observable, of } from 'rxjs';
import { ComponentType } from '@angular/cdk/portal';

@Injectable()
export class BimWorkPackageInlineCreateService extends WorkPackageInlineCreateService {
  constructor(
    readonly injector:Injector,
    private readonly bcfViewpointCreation:BcfViewpointCreationService,
    private readonly viewerBridge:ViewerBridgeService,
  ) {
    super(injector);
  }

  /**
   * Enable the BCF viewpoint capture component as reference class
   */
  public readonly referenceComponentClass:ComponentType<any> = BcfViewpointCaptureComponent;

  /**
   * Update reference button text
   */
  public readonly buttonTexts = {
    reference: this.I18n.t('js.bcf.add_viewpoint'),
    create: this.I18n.t('js.label_create_work_package'),
  };

  /**
   * Enable reference when viewer is available
   */
  public get canReference():Observable<boolean> {
    if (!this.viewerBridge.shouldShowViewer) {
      return of(false);
    }

    return this.viewerBridge.viewerVisible$;
  }
}
