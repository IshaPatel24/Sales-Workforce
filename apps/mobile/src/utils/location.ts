import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

export const LOCATION_TASK_NAME = 'background-location-tracker';

// Define the background task for expo-location
TaskManager.defineTask(LOCATION_TASK_NAME, ({ data, error }) => {
  if (error) {
    console.error('Background location task failed with error:', error);
    return;
  }
  if (data) {
    const { locations } = data as { locations: Location.LocationObject[] };
    const latestLocation = locations[0];
    if (latestLocation) {
      const { latitude, longitude } = latestLocation.coords;
      console.log(
        `[BACKGROUND LOCATION LOG] Time: ${new Date(latestLocation.timestamp).toISOString()} | Lat: ${latitude} | Lng: ${longitude}`
      );
      // In a production app, we would enqueue a sync mutation to post this trace log,
      // or save it to a local history list for supervisor auditing.
    }
  }
});

export const startBackgroundLocationTracking = async (): Promise<boolean> => {
  try {
    // Request permission first
    const { status: foregroundStatus } = await Location.requestForegroundPermissionsAsync();
    if (foregroundStatus !== 'granted') {
      console.warn('Foreground location permission denied.');
      return false;
    }

    const { status: backgroundStatus } = await Location.requestBackgroundPermissionsAsync();
    if (backgroundStatus !== 'granted') {
      console.warn('Background location permission denied.');
      return false;
    }

    const isTaskRegistered = await TaskManager.isTaskRegisteredAsync(LOCATION_TASK_NAME);
    if (!isTaskRegistered) {
      await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 300000, // 5 minutes mock frequency
        distanceInterval: 10, // or every 10 meters
        foregroundService: {
          notificationTitle: 'Field Team Tracking Active',
          notificationBody: 'Your location is monitored while checked-in for payroll audit compliance.',
          notificationColor: '#1f6feb',
        },
      });
      console.log('Background location tracking started successfully.');
    }
    return true;
  } catch (err) {
    console.error('Failed to start background location tracking:', err);
    return false;
  }
};

export const stopBackgroundLocationTracking = async (): Promise<void> => {
  try {
    const isTaskRegistered = await TaskManager.isTaskRegisteredAsync(LOCATION_TASK_NAME);
    if (isTaskRegistered) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
      console.log('Background location tracking stopped.');
    }
  } catch (err) {
    console.error('Failed to stop background location tracking:', err);
  }
};
