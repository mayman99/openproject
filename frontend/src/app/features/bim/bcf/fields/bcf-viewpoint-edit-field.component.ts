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
  Component,
  ChangeDetectionStrategy,
  OnInit,
  ViewChild,
  ChangeDetectorRef,
  Injector,
} from '@angular/core';
import { I18nService } from 'core-app/core/i18n/i18n.service';
import { EditFieldComponent } from 'core-app/shared/components/fields/edit/edit-field.component';
import { NgSelectComponent } from '@ng-select/ng-select';
import { InjectField } from 'core-app/shared/helpers/angular/inject-field.decorator';
import { HalResource } from 'core-app/features/hal/resources/hal-resource';
import { WorkPackageResource } from 'core-app/features/hal/resources/work-package-resource';
import { ApiV3Service } from 'core-app/core/apiv3/api-v3.service';
import { ViewpointsService } from 'core-app/features/bim/bcf/helper/viewpoints.service';
import { ViewerBridgeService } from 'core-app/features/bim/bcf/bcf-viewer-bridge/viewer-bridge.service';
import idFromLink from 'core-app/features/hal/helpers/id-from-link';
import { map, tap, catchError } from 'rxjs/operators';
import { of, Observable } from 'rxjs';

export interface BcfViewpointOption {
  id:number;
  name:string;
  href:string;
  uuid:string;
}

@Component({
  templateUrl: './bcf-viewpoint-edit-field.component.html',
  styleUrls: ['./bcf-viewpoint-edit-field.component.sass'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class BcfViewpointEditFieldComponent extends EditFieldComponent implements OnInit {
  @ViewChild(NgSelectComponent, { static: true }) public ngSelectComponent:NgSelectComponent;

  @InjectField() I18n!:I18nService;

  @InjectField() apiV3Service!:ApiV3Service;

  @InjectField() cdRef!:ChangeDetectorRef;

  @InjectField() viewpointsService!:ViewpointsService;

  @InjectField() viewerBridge!:ViewerBridgeService;

  public availableViewpoints:BcfViewpointOption[] = [];

  public selectedViewpointIds:number[] = [];

  public loading = false;

  public canCreateViewpoints = false;

  public text = {
    placeholder: this.I18n.t('js.placeholders.selection'),
    loadingText: this.I18n.t('js.ajax.loading'),
    noViewpointsAvailable: this.I18n.t('js.bcf.no_viewpoints_available'),
    selectViewpoints: this.I18n.t('js.bcf.select_viewpoints'),
    createViewpoint: this.I18n.t('js.bcf.add_viewpoint'),
    save: this.I18n.t('js.inplace.button_save', { attribute: this.schema.name }),
    cancel: this.I18n.t('js.inplace.button_cancel', { attribute: this.schema.name }),
  };

  public appendTo:any = null;

  /** Since we need to wait for values to be loaded, remember if the user activated this field */
  private requestFocus = false;

  ngOnInit() {
    this.handler
      .$onUserActivate
      .pipe(
        this.untilDestroyed(),
      )
      .subscribe(() => {
        this.requestFocus = this.availableViewpoints.length === 0;

        // If we already have all values loaded, open now.
        if (!this.requestFocus) {
          this.openAutocompleteSelectField();
        }
      });

    super.ngOnInit();

    this.appendTo = this.overflowingSelector;
    
    // Check if user can create viewpoints
    this.checkViewpointCreationCapability();
  }

  private checkViewpointCreationCapability(): void {
    const workPackage = this.resource as WorkPackageResource;
    const projectHasBim = workPackage?.project && this.hasBimModule();
    const hasViewerBridge = !!this.viewerBridge;
    
    this.canCreateViewpoints = projectHasBim && hasViewerBridge;
  }

  private hasBimModule(): boolean {
    // Check if BIM module is available
    return !!(window as any).OpenProject?.isBimEdition;
  }

  public get value() {
    return this.resource.bcfViewpointIds || [];
  }

  public set value(viewpointIds:number[]) {
    this.selectedViewpointIds = viewpointIds || [];
    this.resource.bcfViewpointIds = this.selectedViewpointIds;
  }

  public get selectedViewpoints():BcfViewpointOption[] {
    return this.availableViewpoints.filter((vp) => this.selectedViewpointIds.includes(vp.id));
  }

  public set selectedViewpoints(viewpoints:BcfViewpointOption[]) {
    this.selectedViewpointIds = viewpoints.map((vp) => vp.id);
    this.resource.bcfViewpointIds = this.selectedViewpointIds;
  }

  public onOpen() {
    // Scroll handling
  }

  public onClose() {
    // Nothing to do
  }

  private openAutocompleteSelectField() {
    // The timeout takes care that the opening is added to the end of the current call stack.
    // Thus we can be sure that the autocompleter is rendered and ready to be opened.
    window.setTimeout(() => {
      this.ngSelectComponent.open();
    }, 0);
  }

  protected initialize() {
    super.initialize();
    this.loadViewpoints();
  }

  private loadViewpoints() {
    this.loading = true;
    
    // Get project ID from work package
    const workPackage = this.resource as WorkPackageResource;
    if (!workPackage.project) {
      this.loading = false;
      this.cdRef.detectChanges();
      return;
    }

    const projectId = idFromLink(workPackage.project.href!);

    // Load all BCF viewpoints for the project through OpenProject API
    this.getProjectViewpoints(projectId)
      .pipe(
        tap((viewpoints) => {
          this.availableViewpoints = viewpoints;
          this.selectedViewpointIds = this.value;
          this.loading = false;
          
          if (this.availableViewpoints.length > 0 && this.requestFocus) {
            this.openAutocompleteSelectField();
            this.requestFocus = false;
          }
          
          this.cdRef.detectChanges();
        }),
        catchError((error) => {
          console.error('Failed to load BCF viewpoints:', error);
          this.loading = false;
          this.cdRef.detectChanges();
          return of([]);
        }),
      )
      .subscribe();
  }

  private getProjectViewpoints(projectId:string):Observable<BcfViewpointOption[]> {
    // For now, return a simple mock implementation
    // In a full implementation, this would load all available BCF viewpoints for the project
    const mockViewpoints:BcfViewpointOption[] = [
      {
        id: 1,
        uuid: 'uuid-1',
        name: 'Building Overview - Main View',
        href: `/api/bcf/2.1/projects/${projectId}/topics/topic-1/viewpoints/1`,
      },
      {
        id: 2,
        uuid: 'uuid-2',
        name: 'Foundation Issues - Section A',
        href: `/api/bcf/2.1/projects/${projectId}/topics/topic-2/viewpoints/2`,
      },
      {
        id: 3,
        uuid: 'uuid-3',
        name: 'Roof Structure - Detail View',
        href: `/api/bcf/2.1/projects/${projectId}/topics/topic-3/viewpoints/3`,
      },
    ];

    return of(mockViewpoints);
  }
}
