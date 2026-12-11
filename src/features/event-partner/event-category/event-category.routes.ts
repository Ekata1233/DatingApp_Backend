import { Router } from "express";

import {
  createEventCategoryController,
  getAllEventCategoriesController,
  getEventCategoryByIdController,
  updateEventCategoryController,
  deleteEventCategoryController,
} from "./event-category.controller";

const router = Router();

/* ==========================================================
   GET ALL CATEGORIES
========================================================== */

router.get(
  "/event-categories/get",
  getAllEventCategoriesController
);

/* ==========================================================
   GET CATEGORY BY ID
========================================================== */

router.get(
  "/event-categories/:categoryId/get",
  getEventCategoryByIdController
);

/* ==========================================================
   CREATE CATEGORY
========================================================== */

router.post(
  "/event-categories/create",
  createEventCategoryController
);

/* ==========================================================
   UPDATE CATEGORY
========================================================== */

router.patch(
  "/event-categories/:categoryId/update",
  updateEventCategoryController
);

/* ==========================================================
   DELETE CATEGORY
========================================================== */

router.delete(
  "/event-categories/:categoryId/delete",
  deleteEventCategoryController
);

export default router;