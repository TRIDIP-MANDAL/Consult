import express from "express";
import {
  createServiceRequest,
  getServiceById,
  getAllServices,
  updateService,
  payAndBook,
  getAvailabilityData,
  getCalculatedCostIncludingPlatformCharge
} from "../controller/bookService.controller.js";
import { protect, userRoute } from "../middleware/protectRoute.js";

const bookService = express.Router();

// bookService.post("/create/:mentorId", createServiceRequest);
bookService.post("/create/:mentorId", protect, userRoute, createServiceRequest);

bookService.get("/get/:id", protect, userRoute, getServiceById);

bookService.get("/getall", protect, userRoute, getAllServices);// later// Admin-only query: ?mentor_id=&user_id=

bookService.patch("/update/:id", protect, userRoute, updateService);

bookService.post("/pay-book", protect, userRoute, payAndBook);

bookService.get("/get-availability/:id", getAvailabilityData);

bookService.get("/get-calculated-cost/:duration", protect, userRoute, getCalculatedCostIncludingPlatformCharge);

export default bookService;
