import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { UserRole } from '@repo/shared';
import { User } from '../models/User';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    username: string;
    role: UserRole;
    supervisorId?: string | null;
  };
}

const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_for_mvp';

// Extract JWT token and verify
export const authenticate = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication required. No token provided.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as {
      id: string;
      username: string;
      role: UserRole;
      supervisorId?: string | null;
    };
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }
};

// Check if user has one of the allowed roles
export const requireRole = (allowedRoles: UserRole[]) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Access denied. Insufficient permissions.' });
    }

    next();
  };
};

// Reusable middleware that checks ownership or role permission.
// - resourceIdParamName: parameter name of the resource ID in route (e.g. 'id')
// - resourceModel: mongoose model to query
// - userIdFieldInModel: field name in model containing the user reference (e.g. 'employeeId', 'salespersonId', 'purchaserId')
export const requireOwnershipOrRoles = (
  allowedRolesWithFullAccess: UserRole[],
  userIdFieldInModel: string,
  modelFetcher: (req: Request) => Promise<any>
) => {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        return res.status(401).json({ message: 'Authentication required.' });
      }

      // If user has full access role, bypass check
      if (allowedRolesWithFullAccess.includes(req.user.role)) {
        return next();
      }

      const resource = await modelFetcher(req);
      if (!resource) {
        return res.status(404).json({ message: 'Resource not found' });
      }

      // Check if it belongs to the user
      const resourceOwnerId = resource[userIdFieldInModel]?.toString();
      if (resourceOwnerId && resourceOwnerId === req.user.id) {
        return next();
      }

      // Special case: Supervisors can view/edit their supervisees' resources
      if (req.user.role === UserRole.SUPERVISOR) {
        // Query resource owner to check supervisor
        const owner = await User.findById(resourceOwnerId);
        if (owner && owner.supervisorId?.toString() === req.user.id) {
          return next();
        }
      }

      return res.status(403).json({ message: 'Access denied. You do not own this resource.' });
    } catch (err: any) {
      return res.status(500).json({ message: 'Error checking resource ownership', error: err.message });
    }
  };
};
