import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { Config } from '../models/Config';
import { UserRole } from '@repo/shared';

export class ConfigController {
  static async getConfigs(req: AuthenticatedRequest, res: Response) {
    try {
      const configs = await Config.find({});
      return res.json(configs);
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to fetch configs', error: err.message });
    }
  }

  static async updateConfig(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

      // Enforce: Only ADMIN can configure master limits
      if (req.user.role !== UserRole.ADMIN) {
        return res.status(403).json({ message: 'Only Admins can modify global configuration thresholds.' });
      }

      const { key, value, description } = req.body;
      if (!key || value === undefined) {
        return res.status(400).json({ message: 'key and value are required.' });
      }

      const config = await Config.findOneAndUpdate(
        { key },
        { value, description },
        { new: true, upsert: true }
      );

      return res.json({ message: 'Config updated successfully.', data: config });
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to update config', error: err.message });
    }
  }
}
