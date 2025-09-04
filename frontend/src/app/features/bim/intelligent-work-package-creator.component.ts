import { Component, OnInit, Input, Output, EventEmitter } from '@angular/core';
import { FormControl, Validators } from '@angular/forms';
import { Observable, of } from 'rxjs';
import { map, startWith, catchError } from 'rxjs/operators';

import { IntelligentWorkPackageService, ActivityProcessingResult, BatchActivityResult } from './intelligent-work-package.service';
import { ToastService } from 'core-app/shared/components/toaster/toast.service';

@Component({
  selector: 'op-intelligent-work-package-creator',
  templateUrl: './intelligent-work-package-creator.component.html',
  styleUrls: ['./intelligent-work-package-creator.component.sass']
})
export class IntelligentWorkPackageCreatorComponent implements OnInit {
  @Input() projectId!: string;
  @Input() ifcModelPath?: string;
  @Output() workPackageCreated = new EventEmitter<{id: number; subject: string}>();

  activityControl = new FormControl('', [Validators.required, Validators.minLength(10)]);
  isProcessing = false;
  suggestions: string[] = [];
  pythonConnectionStatus: 'unknown' | 'connected' | 'error' = 'unknown';

  // For batch processing
  batchMode = false;
  batchActivities: string[] = [''];
  batchResults: any[] = [];

  constructor(
    private intelligentWpService: IntelligentWorkPackageService,
    private toastService: ToastService
  ) {}

  ngOnInit(): void {
    this.suggestions = this.intelligentWpService.getActivitySuggestions(this.projectId);
    this.testPythonConnection();
  }

  testPythonConnection(): void {
    this.intelligentWpService.testPythonConnection(this.projectId)
      .pipe(
        catchError(error => {
          this.pythonConnectionStatus = 'error';
          return of({ success: false, error: error.message });
        })
      )
      .subscribe((result: {success: boolean; message?: string; error?: string}) => {
        this.pythonConnectionStatus = result.success ? 'connected' : 'error';
        if (!result.success) {
          console.warn('Python connection test failed:', result.error);
        }
      });
  }

  createFromActivity(): void {
    if (this.activityControl.invalid || this.isProcessing) {
      return;
    }

    const description = this.activityControl.value!;
    this.isProcessing = true;

    this.intelligentWpService.createFromActivity(this.projectId, description, this.ifcModelPath)
      .pipe(
        catchError(error => {
          this.toastService.addError('Failed to create work package from activity');
          return of({ success: false, error: error.message } as ActivityProcessingResult);
        })
      )
      .subscribe((result: ActivityProcessingResult) => {
        this.isProcessing = false;

        if (result.success && result.work_package) {
          this.toastService.addSuccess(
            `Work package "${result.work_package.subject}" created successfully with ${result.work_package.bcf_viewpoint_count} viewpoint(s)`
          );
          
          this.workPackageCreated.emit({
            id: result.work_package.id,
            subject: result.work_package.subject
          });

          // Clear the form
          this.activityControl.reset();
        } else {
          this.toastService.addError(result.error || 'Unknown error occurred');
        }
      });
  }

  useSuggestion(suggestion: string): void {
    this.activityControl.setValue(suggestion);
  }

  // Batch processing methods
  toggleBatchMode(): void {
    this.batchMode = !this.batchMode;
    if (!this.batchMode) {
      this.batchActivities = [''];
      this.batchResults = [];
    }
  }

  addBatchActivity(): void {
    this.batchActivities.push('');
  }

  removeBatchActivity(index: number): void {
    if (this.batchActivities.length > 1) {
      this.batchActivities.splice(index, 1);
    }
  }

  processBatchActivities(): void {
    const validActivities = this.batchActivities.filter(activity => activity.trim().length >= 10);
    
    if (validActivities.length === 0) {
      this.toastService.addError('Please provide at least one valid activity description (minimum 10 characters)');
      return;
    }

    this.isProcessing = true;
    this.batchResults = [];

    this.intelligentWpService.createBatchFromActivities(this.projectId, validActivities, this.ifcModelPath)
      .pipe(
        catchError(error => {
          this.toastService.addError('Failed to process batch activities');
          return of({ 
            success: false, 
            total_processed: 0,
            successful: 0,
            failed: 0,
            results: [],
            error: error.message 
          } as BatchActivityResult & {error?: string});
        })
      )
      .subscribe((result: BatchActivityResult & {error?: string}) => {
        this.isProcessing = false;

        if (result.success) {
          this.batchResults = result.results;
          this.toastService.addSuccess(
            `Batch processing completed: ${result.successful} successful, ${result.failed} failed`
          );
        } else {
          this.toastService.addError(result.error || 'Batch processing failed');
        }
      });
  }

  get canCreateFromActivity(): boolean {
    return this.activityControl.valid && 
           !this.isProcessing && 
           this.pythonConnectionStatus === 'connected';
  }

  get canProcessBatch(): boolean {
    const validCount = this.batchActivities.filter(activity => activity.trim().length >= 10).length;
    return validCount > 0 && 
           !this.isProcessing && 
           this.pythonConnectionStatus === 'connected';
  }
}
