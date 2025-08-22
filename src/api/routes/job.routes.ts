import { Router } from 'express';
import { ProfileController } from '../controllers/ProfileController';
import { ValidationMiddleware } from '../middlewares/validation.middleware';

const router = Router();
const profileController = new ProfileController();

// Route pour vérifier le statut d'un job
router.get(
  '/:jobId',
  ValidationMiddleware.validateJobId(),
  profileController.getJobStatus.bind(profileController)
);

export const jobRoutes = router;