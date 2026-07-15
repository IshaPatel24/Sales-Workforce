import { Notification } from '../models/Notification';

export interface INotificationService {
  sendPush(userId: string, title: string, body: string): Promise<boolean>;
}

export class NotificationService implements INotificationService {
  async sendPush(userId: string, title: string, body: string): Promise<boolean> {
    console.log(`[PUSH NOTIFICATION] To: ${userId} | Title: "${title}" | Body: "${body}"`);
    try {
      await Notification.create({
        userId,
        title,
        body,
        read: false,
      });
      return true;
    } catch (error) {
      console.error('Error saving notification:', error);
      return false;
    }
  }
}

export const notificationService = new NotificationService();
