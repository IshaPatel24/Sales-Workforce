import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/User';
import { LoginSchema, RegisterSchema } from '@repo/shared';

const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_for_mvp';

export class AuthController {
  static async register(req: Request, res: Response) {
    try {
      const result = RegisterSchema.safeParse(req.body);
      if (!result.success) {
        return res.status(400).json({ message: 'Validation failed', errors: result.error.errors });
      }

      const { username, password, role, baseSalary, supervisorId } = result.data;

      const existingUser = await User.findOne({ username });
      if (existingUser) {
        return res.status(400).json({ message: 'Username already taken' });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      
      const user = await User.create({
        username,
        passwordHash,
        role,
        baseSalary,
        supervisorId: supervisorId ? supervisorId : null,
      });

      return res.status(201).json({
        message: 'User registered successfully',
        user: {
          id: user._id,
          username: user.username,
          role: user.role,
          baseSalary: user.baseSalary,
          supervisorId: user.supervisorId,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ message: 'Registration failed', error: err.message });
    }
  }

  static async login(req: Request, res: Response) {
    try {
      const result = LoginSchema.safeParse(req.body);
      if (!result.success) {
        return res.status(400).json({ message: 'Validation failed', errors: result.error.errors });
      }

      const { username, password } = result.data;
      const user = await User.findOne({ username });
      if (!user) {
        return res.status(401).json({ message: 'Invalid username or password' });
      }

      const isMatch = await bcrypt.compare(password, user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ message: 'Invalid username or password' });
      }

      // Embed ID and role in JWT
      const token = jwt.sign(
        {
          id: user._id,
          username: user.username,
          role: user.role,
          supervisorId: user.supervisorId,
        },
        JWT_SECRET,
        { expiresIn: '7d' }
      );

      return res.json({
        message: 'Login successful',
        token,
        user: {
          id: user._id,
          username: user.username,
          role: user.role,
          baseSalary: user.baseSalary,
          supervisorId: user.supervisorId,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ message: 'Login failed', error: err.message });
    }
  }

  static async getSupervisors(req: Request, res: Response) {
    try {
      // Find supervisors, management or admin
      const supervisors = await User.find({
        role: { $in: ['SUPERVISOR', 'TOP_MANAGEMENT', 'ADMIN'] }
      }).select('username role _id');
      
      return res.json(supervisors);
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to fetch supervisors', error: err.message });
    }
  }

  static async getEmployees(req: Request, res: Response) {
    try {
      // Fetch all employees to assign salaries/view lists
      const employees = await User.find().select('username role baseSalary supervisorId _id');
      return res.json(employees);
    } catch (err: any) {
      return res.status(500).json({ message: 'Failed to fetch employees', error: err.message });
    }
  }
}
