import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface ActivityProcessingResult {
  success: boolean;
  work_package?: {
    id: number;
    subject: string;
    description: string;
    bcf_viewpoint_count: number;
  };
  error?: string;
  details?: string;
}

export interface BatchActivityResult {
  success: boolean;
  total_processed: number;
  successful: number;
  failed: number;
  results: Array<{
    success: boolean;
    description: string;
    work_package?: {
      id: number;
      subject: string;
    };
    error?: string;
  }>;
}

@Injectable()
export class IntelligentWorkPackageService {
  constructor(private http: HttpClient) {}

  /**
   * Create a work package from a natural language activity description
   */
  createFromActivity(
    projectId: string,
    description: string,
    ifcModelPath?: string
  ): Observable<ActivityProcessingResult> {
    const url = `/projects/${projectId}/api/v1/activities/create_from_activity`;
    
    const payload = {
      description: description,
      ...(ifcModelPath && { ifc_model_path: ifcModelPath })
    };

    return this.http.post<ActivityProcessingResult>(url, payload);
  }

  /**
   * Create multiple work packages from an array of activity descriptions
   */
  createBatchFromActivities(
    projectId: string,
    descriptions: string[],
    ifcModelPath?: string
  ): Observable<BatchActivityResult> {
    const url = `/projects/${projectId}/api/v1/activities/create_batch_from_activities`;
    
    const payload = {
      descriptions: descriptions,
      ...(ifcModelPath && { ifc_model_path: ifcModelPath })
    };

    return this.http.post<BatchActivityResult>(url, payload);
  }

  /**
   * Test the Python bridge connection
   */
  testPythonConnection(projectId: string): Observable<{success: boolean; message?: string; error?: string}> {
    const url = `/projects/${projectId}/api/v1/activities/test_python_connection`;
    return this.http.get<{success: boolean; message?: string; error?: string}>(url);
  }

  /**
   * Get suggestions for activity descriptions based on IFC model content
   */
  getActivitySuggestions(projectId: string): string[] {
    // This could be enhanced to dynamically generate suggestions based on IFC model analysis
    return [
      "Installing HVAC ducts in conference rooms on the 3rd floor",
      "Painting lobby walls on the ground floor", 
      "Mounting electrical panels in mechanical rooms",
      "Installing lighting fixtures in office spaces on the 2nd floor",
      "Removing old piping from basement mechanical room",
      "Inspecting fire safety equipment in corridors",
      "Installing windows in east-facing offices",
      "Waterproofing basement walls",
      "Installing elevator equipment in shaft",
      "Mounting security cameras in parking areas"
    ];
  }
}
