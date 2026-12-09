import { AppError } from '../exception/AppError.js';
import * as bookServiceService from '../service/bookService.service.js';
import { calculateCost } from '../lib/others.js'

const handleError = (res, error, fallbackMsg) => {
  if (error instanceof AppError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  return res.status(500).json({ success: false, message: fallbackMsg, error: error.message });
};

const createServiceRequest = async (req, res) => {
  try {
    const { duration, scheduled_date, scheduled_time, cost, currency } = req.body;
    const service = await bookServiceService.createServiceRequest({
      authUser: req.user,
      mentorId: req.params.mentorId,
      duration,
      scheduled_date,
      scheduled_time,
      cost,
      currency,
      ip: req.ip,
    });
    return res.status(201).json({
      success: true,
      message: 'Booking request created successfully.',
      data: service,
    });
  } catch (error) {
    return handleError(res, error, 'Unable to create booking request, please try again later.');
  }
};

const getServiceById = async (req, res) => {
  try {
    const service = await bookServiceService.getServiceById({
      id: req.params.id,
      authUser: req.user,
    });
    return res.status(200).json({
      success: true,
      message: 'Service booking fetched successfully.',
      data: service,
    });
  } catch (error) {
    return handleError(res, error, 'Unable to fetch service booking.');
  }
};

const getAllServices = async (req, res) => {
  try {
    const services = await bookServiceService.getAllServices({
      authUser: req.user,
      query: req.query,
    });
    return res.status(200).json({
      success: true,
      message: 'Service bookings fetched successfully.',
      data: services,
      hasMore: services.length === (Math.max(parseInt(req.query.limit, 10) || 10, 1)),
    });
  } catch (error) {
    return handleError(res, error, 'Unable to fetch service bookings.');
  }
};

const updateService = async (req, res) => {
  try {
    const updated = await bookServiceService.updateService({
      id: req.params.id,
      authUser: req.user,
      body: req.body,
      ip: req.ip,
    });
    return res.status(200).json({
      message: 'Service booking updated successfully.',
      data: updated,
    });
  } catch (error) {
    return handleError(res, error, 'Unable to update service booking.');
  }
};

const payAndBook = async (req, res) => {
  try {
    // apply redis lock for coliding sessions if at a time 2 people are trying to book session with same person and overlapping time.
    const { sessionId } = req.body;
    const authUser = req.user;
    const ip = req.ip || req.headers['x-forwarded-for'] || 'Unknown';
    const data = await bookServiceService.payBookService(sessionId, authUser, ip);
    return res.status(200).json({
      success: true,
      message: 'Payment initiated successfully.',
      data,
    });
  } catch (error) {
    return handleError(res, error, 'Failed to initiate payment.');
  }
};

const getAvailabilityData = async(req, res)=>{
  try {
    const services = await bookServiceService.gatAvailabilityData(req?.params?.id);
    return res.status(200).json({
      success: true,
      message: 'Availability data fetched successfully.',
      data: services,
    });
  } catch (error) {
    return handleError(res, error, 'Unable to fetch availability data.');
  }
}

const getCalculatedCostIncludingPlatformCharge = (req, res)=>{
  try {
    const duration = req?.params?.duration;
    const calculatedCost = calculateCost(duration);
    return res.status(200).json({
      success: true,
      message: 'Calculated cost fetched successfully.',
      data: calculatedCost,
    });
  } catch (error) {
    return handleError(res, error, 'Unable to fetch calculated cost.');
  }
}

export { createServiceRequest, getServiceById, getAllServices, updateService, payAndBook, getAvailabilityData, getCalculatedCostIncludingPlatformCharge };