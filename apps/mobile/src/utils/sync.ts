import {
  getMutationsQueue,
  deleteMutation,
  updateRecordSyncStatus,
  saveLocalSale,
  saveLocalPurchase,
  saveLocalExpense,
  saveLocalAttendance
} from './sqlite';

export interface SyncReport {
  success: boolean;
  syncedCount: number;
  conflicts: any[];
  error?: string;
}

export const syncWithServer = async (token: string): Promise<SyncReport> => {
  try {
    const queue = await getMutationsQueue();
    if (queue.length === 0) {
      return { success: true, syncedCount: 0, conflicts: [] };
    }

    // Format payload for Express API sync endpoint
    const formattedMutations = queue.map((mut) => ({
      id: mut.clientUuid,
      action: mut.action,
      type: mut.type,
      payload: JSON.parse(mut.payload),
      timestamp: mut.timestamp,
      version: mut.version,
    }));

    const res = await fetch('http://localhost:5001/api/sync', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mutations: formattedMutations }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Sync post failed');
    }

    const syncedResults = data.results || [];
    const conflicts = data.conflicts || [];

    // Process results: Remove successful mutations from local queue and set synced status
    for (const result of syncedResults) {
      const correspondingMutation = queue.find((m) => m.clientUuid === result.id);
      if (correspondingMutation) {
        // Remove from SQLite queue
        await deleteMutation(correspondingMutation.id);

        // Update local sync status in SQLite tables
        let tableName: 'local_sales' | 'local_purchases' | 'local_expenses' | 'local_attendance' = 'local_sales';
        let idField = 'id';

        if (correspondingMutation.type === 'sales') {
          tableName = 'local_sales';
        } else if (correspondingMutation.type === 'purchases') {
          tableName = 'local_purchases';
        } else if (correspondingMutation.type === 'expenses') {
          tableName = 'local_expenses';
        } else if (correspondingMutation.type === 'attendance') {
          tableName = 'local_attendance';
          idField = 'date';
        }

        await updateRecordSyncStatus(tableName, idField, result.id, 1);
      }
    }

    // Process conflicts: Remove from queue so it does not block the queue forever, but log the conflict.
    // In Last-Write-Wins (LWW), the offline write that lost is silently ignored, and we mark it as synced.
    for (const conflict of conflicts) {
      const correspondingMutation = queue.find((m) => m.clientUuid === conflict.id);
      if (correspondingMutation) {
        // Pop from queue
        await deleteMutation(correspondingMutation.id);

        let tableName: 'local_sales' | 'local_purchases' | 'local_expenses' | 'local_attendance' = 'local_sales';
        let idField = 'id';

        if (correspondingMutation.type === 'sales') tableName = 'local_sales';
        else if (correspondingMutation.type === 'purchases') tableName = 'local_purchases';
        else if (correspondingMutation.type === 'expenses') tableName = 'local_expenses';
        else if (correspondingMutation.type === 'attendance') {
          tableName = 'local_attendance';
          idField = 'date';
        }

        // Mark it as synced so it stops trying to push, but retains the local database state or is marked as conflict
        await updateRecordSyncStatus(tableName, idField, conflict.id, 1);
        console.warn(`[SYNC CONFLICT] Mutation ID ${conflict.id} rejected. Reason: ${conflict.reason}`);
      }
    }

    return {
      success: true,
      syncedCount: syncedResults.length,
      conflicts,
    };
  } catch (err: any) {
    console.error('Synchronization failed:', err);
    return {
      success: false,
      syncedCount: 0,
      conflicts: [],
      error: err.message,
    };
  }
};
