// One Analytics Engine data point per page view. IDs only: no IP, user agent, email or
// answers. Queried later as index1 = workspace, blob1 = event, blob2 = resource type,
// blob3 = resource id; count with SUM(_sample_interval).

export type ViewDataPoint = { indexes: [string]; blobs: [string, string, string]; doubles: [number] };

export function viewDataPoint(workspaceId: string, resourceType: string, resourceId: string): ViewDataPoint {
  return { indexes: [workspaceId], blobs: ["view", resourceType, resourceId], doubles: [1] };
}

// Analytics must never break a page.
export function recordView(dataset: Pick<AnalyticsEngineDataset, "writeDataPoint">, point: ViewDataPoint): boolean {
  try {
    dataset.writeDataPoint(point);
    return true;
  } catch (err) {
    console.error(JSON.stringify({ op: "views.write", name: err instanceof Error ? err.name : "unknown" }));
    return false;
  }
}
