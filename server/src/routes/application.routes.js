import { Router } from 'express';
import {
  createApplication,
  deleteApplication,
  getApplication,
  getStats,
  listApplications,
  updateApplication,
} from '../controllers/application.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate, validateObjectId } from '../middleware/validate.js';
import {
  createApplicationSchema,
  listQuerySchema,
  updateApplicationSchema,
} from '../validators/application.validators.js';

const router = Router();

router.use(requireAuth);

// Registered before "/:id" so "stats" is not treated as an id.
router.get('/stats', getStats);

router
  .route('/')
  .get(validate(listQuerySchema, 'query'), listApplications)
  .post(validate(createApplicationSchema), createApplication);

router
  .route('/:id')
  .all(validateObjectId)
  .get(getApplication)
  .patch(validate(updateApplicationSchema), updateApplication)
  .delete(deleteApplication);

export default router;
