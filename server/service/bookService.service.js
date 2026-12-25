import { calculateCost, createAuditLog, sendMail } from '../lib/others.js';
import {
  findMentorById,
  findUserEmailById,
  createService as repoCreateService,
  findServiceById,
  findServiceByIdSimple,
  findAllServices as repoFindAllServices,
  updateService as repoUpdateService,
  findServicesByFilter
} from '../repository/bookService.repository.js';
import {
  ValidationError,
  NotFoundError,
  ForbiddenError,
} from '../exception/AppError.js';
import { initiateTrnsctn, syncOrderStatusFromPaytm } from './payment.service.js';
import prisma from '../model/db.js';

// ─── Mail helper ──────────────────────────────────────────────────────────────

const formatDatePart = (d) => {
  if (!d) return 'N/A';
  const date = new Date(d);
  return `${date.getDate()}/${date.getMonth() + 1}/${date.getFullYear().toString().slice(-2)}`;
};

const formatTimePart = (t) => {
  if (!t) return 'N/A';
  return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase();
};

const sendSessionUpdateMail = async ({ recipientId, existing, updateData, updatedByName, purpose }) => {
  const result = await findUserEmailById(recipientId);
  if (!result?.email) return;

  console.log('Rslt of msn email dhundo ', result);

  const prev_date = formatDatePart(existing.scheduled_date);
  const crnt_date = formatDatePart(updateData.scheduled_date || existing.scheduled_date);
  const prev_time = formatTimePart(existing.scheduled_time);
  const crnt_time = formatTimePart(updateData.scheduled_time || existing.scheduled_time);
  const prev_dur = existing.duration ? `${existing.duration} min` : 'N/A';
  const crnt_dur = (updateData.duration || existing.duration) ? `${(updateData.duration || existing.duration)} min` : 'N/A';
  const prev_cost = existing.cost !== undefined && existing.cost !== null ? `${existing.cost} ${existing.currency || 'INR'}` : 'N/A';
  const resolvedCost = updateData.cost !== undefined ? updateData.cost : existing.cost;
  const crnt_cost = resolvedCost !== undefined && resolvedCost !== null
    ? `${resolvedCost} ${existing.currency || 'INR'}` : 'N/A';

  const tableHTML = `
    <table border="1" cellpadding="8" cellspacing="0" style="border-collapse: collapse; width: 100%; max-width: 600px; margin-top: 16px; font-family: sans-serif;">
      <thead>
        <tr style="background-color: #f3f4f6;">
          <th style="text-align: left;">Field</th>
          <th style="text-align: left;">Previous session data</th>
          <th style="text-align: left;">Current session data</th>
        </tr>
      </thead>
      <tbody>
        <tr><td><strong>Date</strong></td><td>${prev_date}</td><td>${crnt_date}</td></tr>
        <tr><td><strong>Time</strong></td><td>${prev_time}</td><td>${crnt_time}</td></tr>
        <tr><td><strong>Duration</strong></td><td>${prev_dur}</td><td>${crnt_dur}</td></tr>
        <tr><td><strong>Cost</strong></td><td>${prev_cost}</td><td>${crnt_cost}</td></tr>
      </tbody>
    </table>
  `;

  let mailBody = '';
  let mailHTML = '';
  let mailSubject = '';

  switch (purpose) {
    case 'mntr_aprvl':
      mailBody = `Dear customer, your session with ${updatedByName} is approved. Make the payment for this session to continue further.\n\nChanges:\nDate: ${prev_date} -> ${crnt_date}\nTime: ${prev_time} -> ${crnt_time}\nDuration: ${prev_dur} -> ${crnt_dur}\nCost: ${prev_cost} -> ${crnt_cost}`;
      mailHTML = `<p>Dear customer, your session with <strong>${updatedByName}</strong> is approved. Make the payment for this session to continue further.</p>${tableHTML}`;
      mailSubject = `Session with Mentor ${updatedByName} is Approved!`;
      break;

    case 'infrm_mentor':
      mailBody = `Dear mentor, your session with ${updatedByName} is updated. Kindly approve this session to continue further.\n\nChanges:\nDate: ${prev_date} -> ${crnt_date}\nTime: ${prev_time} -> ${crnt_time}\nDuration: ${prev_dur} -> ${crnt_dur}\nCost: ${prev_cost} -> ${crnt_cost}`;
      mailHTML = `<p>Dear mentor, your session with <strong>${updatedByName}</strong> is updated. Kindly approve this session to continue further.</p>${tableHTML}`;
      mailSubject = `Session with User ${updatedByName} is Updated!`;
      break;

    case 'infrm_user':
      mailBody = `Dear customer, your session with ${updatedByName} is updated. Please wait for mentor approval.\n\nChanges:\nDate: ${prev_date} -> ${crnt_date}\nTime: ${prev_time} -> ${crnt_time}\nDuration: ${prev_dur} -> ${crnt_dur}\nCost: ${prev_cost} -> ${crnt_cost}`;
      mailHTML = `<p>Dear customer, your session with <strong>${updatedByName}</strong> is updated. Please wait for mentor approval.</p>${tableHTML}`;
      mailSubject = `Session with Mentor ${updatedByName} is Updated!`;
      break;

    case 'cancel_by_user':
      mailBody = `Dear mentor, your session with ${updatedByName} has been canceled by the user. No further action is needed.`;
      mailHTML = `<p>Dear mentor, your session with <strong>${updatedByName}</strong> has been <strong>canceled</strong> by <strong>${updatedByName}</strong>. No further action is needed.</p>`;
      mailSubject = `Session with User ${updatedByName} has been Canceled`;
      break;

    case 'cancel_by_mentor':
      mailBody = `Dear customer, your session with ${updatedByName} has been canceled by the mentor. Please reach out if you have any questions.`;
      mailHTML = `<p>Dear customer, your session with <strong>${updatedByName}</strong> has been <strong>canceled</strong> by <strong>${updatedByName}</strong>. Please reach out if you have any questions.</p>`;
      mailSubject = `Session with Mentor ${updatedByName} has been Canceled`;
      break;
  }

  sendMail(result.email, mailSubject, mailBody, mailHTML);
};

const createServiceRequest = async ({ authUser, mentorId, duration, scheduled_date, scheduled_time, cost, currency, ip }) => {
  if (!mentorId) throw new ValidationError('mentorId is required.');

  if (!duration || !scheduled_date || !scheduled_time) {
    throw new ValidationError('duration, scheduled_date, and scheduled_time are required.');
  }

  const mentor = await findMentorById(mentorId);
  if (!mentor || !mentor.active_mentor) {
    throw new NotFoundError('Mentor not found or not a registered mentor.');
  }

  if (String(authUser.id) === String(mentorId)) {
    throw new ValidationError('You cannot book a session with yourself.');
  }

  assertFutureSessionTime(scheduled_date, scheduled_time, duration);

  const collision = await collidingSession({ userId: mentorId, date: scheduled_date, time: scheduled_time, duration: duration });
  if (collision) {
    throw new ValidationError(`Mentor already have session at the time you have selected e.g ${collision.date}, ${collision.time} to . Please try another time slot.`);
  }

  const service = await repoCreateService({
    mentor_id: BigInt(mentorId),
    user_id: BigInt(authUser.id),
    duration: String(duration),
    scheduled_date: new Date(scheduled_date),
    scheduled_time: new Date(scheduled_time),
    cost: cost ?? 0,
    currency: currency ?? 'INR',
    status: 'INITIATED',
  });

  createAuditLog({
    table_name: 'Consultancy_service',
    record_id: service.id,
    action: 'CREATE',
    user_id: authUser.id,
    role: authUser.role || 'USER',
    ip_address: ip
  });

  sendMail(
    mentor.user.email,
    'New Service Request',
    `You have received a new service request from ${authUser.full_name}.`
  );

  return service;
};

const getServiceById = async ({ id, authUser }) => {
  const service = await findServiceById(id);
  if (!service) throw new NotFoundError('Service booking not found.');

  const isMentor = String(service.mentor_id) === String(authUser.id);
  const isUser = String(service.user_id) === String(authUser.id);
  const isAdmin = authUser.role === 'ADMIN';

  if (!isMentor && !isUser && !isAdmin) {
    throw new ForbiddenError('You are not authorized to view this booking.');
  }

  return service;
};

const getAllServices = async ({ authUser, query }) => {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.max(parseInt(query.limit, 10) || 10, 1);
  const status = query.status?.toString().trim().toUpperCase() || null;

  const where = {};
  switch (authUser.role) {
    case 'USER':
      where.user_id = BigInt(authUser.id);
      break;
    case 'MENTOR':
      where.OR = [
        { user_id: BigInt(authUser.id) },
        { mentor_id: BigInt(authUser.id) },
      ];
      break;
    case 'ADMIN':
      if (query.mentor_id) where.mentor_id = BigInt(query.mentor_id);
      if (query.user_id) where.user_id = BigInt(query.user_id);
      break;
  }

  const validStatuses = ['INITIATED', 'SCHEDULED', 'CANCELED', 'DONE', 'ONGOING'];
  if (status && validStatuses.includes(status)) {
    where.status = status;
  } else {
    where.status = { in: ['INITIATED', 'SCHEDULED', 'ONGOING'] };
  }

  return repoFindAllServices({ where, page, limit });
};

const updateService = async ({ id, authUser, body, ip }) => {
  const existing = await findServiceByIdSimple(id);
  if (!existing) throw new NotFoundError('Service booking not found.');

  const isMentor = String(existing.mentor_id) === String(authUser.id);
  const isUser = String(existing.user_id) === String(authUser.id);
  const isAdmin = authUser.role === 'ADMIN';

  if (!isMentor && !isUser && !isAdmin) {
    throw new ForbiddenError('You are not authorized to update this booking.');
  }

  let { duration, scheduled_date, scheduled_time, rating, opinion, approved_by_mentor, cost, status } = body;
  console.log('request body update ', body);
  const updateData = {};

  if (status !== 'CANCELED' && (scheduled_date !== undefined || scheduled_time !== undefined || approved_by_mentor == true)) {
    assertFutureSessionTime(
      scheduled_date ?? existing.scheduled_date,
      scheduled_time ?? existing.scheduled_time,
      duration ?? existing.duration
    );
  }

  if (scheduled_date || scheduled_time || duration >= 0 || approved_by_mentor) {
    if (approved_by_mentor) {
      scheduled_date = scheduled_date || existing.scheduled_date;
      scheduled_time = scheduled_time || existing.scheduled_time;
      duration = duration || existing.duration;
    }
    const collision = await collidingSession({ sessionId: id, userId: existing.mentor_id, date: scheduled_date, time: scheduled_time, duration: duration });
    if (collision) {
      throw new ValidationError(`Mentor already have session at the time you have selected e.g ${collision.date}, ${collision.time}. Please try another time slot.`);
    }
  }

  if (status === 'CANCELED') {
    if (!isUser && !isMentor && !isAdmin) {
      throw new ForbiddenError('You are not authorized to cancel this booking.');
    }
    if (existing.status !== 'INITIATED') {
      throw new ForbiddenError(
        `Only sessions in INITIATED status can be canceled. Current status: ${existing.status}.`
      );
    }

    updateData.status = 'CANCELED';
    const updated = await repoUpdateService(id, updateData);

    createAuditLog({
      table_name: 'Consultancy_service',
      record_id: updated.id,
      action: 'UPDATE',
      previous_data: existing,
      updated_data: updateData,
      user_id: authUser.id,
      role: authUser.role,
      ip_address: ip
    });

    if (isUser && !isMentor) {
      sendSessionUpdateMail({ recipientId: existing.mentor_id, existing, updateData, updatedByName: authUser.name, purpose: 'cancel_by_user' });
    } else if (isMentor) {
      sendSessionUpdateMail({ recipientId: existing.user_id, existing, updateData, updatedByName: authUser.name, purpose: 'cancel_by_mentor' });
    }

    return updated;
  }

  if (isAdmin) {
    if (duration !== undefined) updateData.duration = String(duration);
    if (scheduled_date !== undefined) updateData.scheduled_date = new Date(scheduled_date);
    if (scheduled_time !== undefined) updateData.scheduled_time = new Date(scheduled_time);
    if (approved_by_mentor !== undefined) updateData.approved_by_mentor = approved_by_mentor;
    if (cost !== undefined) updateData.cost = cost;
  } else if (isUser && !isMentor) {
    if (
      (duration !== undefined || scheduled_date !== undefined || scheduled_time !== undefined) &&
      existing.status !== 'INITIATED'
    ) {
      throw new ForbiddenError('You can only reschedule a booking while it is in INITIATED status.');
    }
    if (duration !== undefined) updateData.duration = String(duration);
    if (scheduled_date !== undefined) updateData.scheduled_date = new Date(scheduled_date);
    if (scheduled_time !== undefined) updateData.scheduled_time = new Date(scheduled_time);
    if (cost !== undefined) updateData.cost = cost;
    updateData.approved_by_mentor = false;

    if (rating !== undefined || opinion !== undefined) {
      if (existing.status !== 'DONE') {
        throw new ForbiddenError('You can only rate/review a session after it is completed (DONE).');
      }
      if (rating !== undefined) updateData.rating = rating;
      if (opinion !== undefined) updateData.opinion = opinion;
    }
    sendSessionUpdateMail({ recipientId: existing.mentor_id, existing, updateData, updatedByName: authUser.name, purpose: 'infrm_mentor' });
  } else if (isMentor && authUser.role === 'MENTOR') {
    if (cost !== undefined) updateData.cost = cost;
    if (duration !== undefined) updateData.duration = String(duration);
    if (scheduled_date !== undefined) updateData.scheduled_date = new Date(scheduled_date);
    if (scheduled_time !== undefined) updateData.scheduled_time = new Date(scheduled_time);

    if (approved_by_mentor == true && existing.approved_by_mentor == false) {
      updateData.approved_by_mentor = true;
      sendSessionUpdateMail({ recipientId: existing.user_id, existing, updateData, updatedByName: authUser.name, purpose: 'mntr_aprvl' });
    } else {
      sendSessionUpdateMail({ recipientId: existing.user_id, existing, updateData, updatedByName: authUser.name, purpose: 'infrm_user' });
    }
  }

  if (Object.keys(updateData).length === 0) {
    throw new ValidationError('No valid fields provided for update.');
  }

  const updated = await repoUpdateService(id, updateData);

  createAuditLog({
    table_name: 'Consultancy_service',
    record_id: updated.id,
    action: 'UPDATE',
    previous_data: existing,
    updated_data: updateData,
    user_id: authUser.id,
    role: authUser.role,
    ip_address: ip
  });

  return updated;
};

const getSessionInterval = (dateInput, timeInput, durationInput) => {
  const d = new Date(dateInput);
  const t = new Date(timeInput);
  const durationMinutes = Number(durationInput);

  if (Number.isNaN(d.getTime()) || Number.isNaN(t.getTime())) {
    throw new ValidationError('Invalid scheduled date or time.');
  }
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    throw new ValidationError('Session duration must be a positive number of minutes.');
  }

  const startMs = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate(),
    t.getUTCHours(),
    t.getUTCMinutes(),
    t.getUTCSeconds()
  );
  const endMs = startMs + durationMinutes * 60_000;

  return { startMs, endMs };
};

const assertFutureSessionTime = (dateInput, timeInput, durationInput) => {
  const { startMs } = getSessionInterval(dateInput, timeInput, durationInput);
  if (startMs <= Date.now()) {
    throw new ValidationError('Scheduled date and time must be in the future.');
  }
};

const isCollision = ({ req_st, req_end, exist_start, exist_end }) => {
  if (exist_start <= req_st && req_end <= exist_end) return true;
  if (req_st <= exist_start && req_end <= exist_end && exist_start < req_end) return true;
  if (exist_start <= req_st && req_st < exist_end && exist_end <= req_end) return true;
  if (req_st <= exist_start && exist_end <= req_end) return true;
  return false;

}

const collidingSession = async ({ sessionId, userId, date, time, duration }) => {
  const { startMs, endMs } = getSessionInterval(date, time, duration);
  const upcoming_sessions = await findServicesByFilter(userId);

  for (const existing of upcoming_sessions) {
    if (existing.status !== 'SCHEDULED' && existing.status !== 'ONGOING') continue;
    if (sessionId && existing.id && String(existing.id) === String(sessionId)) continue;

    const existingDuration = Number(existing.duration);
    if (!Number.isFinite(existingDuration) || existingDuration <= 0) continue;

    const { startMs: existingStartMs, endMs: existingEndMs } = getSessionInterval(
      existing.scheduled_date,
      existing.scheduled_time,
      existingDuration
    );

    // if (startMs < existingEndMs && existingStartMs < endMs) {
    //   const existingStart = new Date(existingStartMs);
    //   const existingEnd = new Date(existingEndMs);
    //   return {
    //     date: formatDatePart(existingStart),
    //     time: `${formatTimePart(existingStart)} to ${formatTimePart(existingEnd)}`,
    //   };
    // }
    if (isCollision({ req_st: startMs, req_end: endMs, exist_start: existingStartMs, exist_end: existingEndMs })) {
      // if (startMs < existingEndMs && existingStartMs < endMs) {
      const existingStart = new Date(existingStartMs);
      const existingEnd = new Date(existingEndMs);
      return {
        date: formatDatePart(existingStart),
        time: `${formatTimePart(existingStart)} to ${formatTimePart(existingEnd)}`,
      };
    }
  }

  return null;
};

const gatAvailabilityData = async (userId) => {
  return findServicesByFilter(userId);
}

const payBookService = async (sessionId, authUser, ip) => {
  const service = await findServiceByIdSimple(sessionId);
  if (!service) throw new NotFoundError('Service booking not found.');

  if (String(service.user_id) !== String(authUser.id) && authUser.role !== 'ADMIN') {
    throw new ForbiddenError('You are not authorized to pay for this booking.');
  }

  if (!service.approved_by_mentor) {
    throw new ValidationError('Session is not yet approved by the mentor.');
  }
  if (service.status !== 'INITIATED') {
    throw new ValidationError(`Session cannot be paid in status: ${service.status}.`);
  }
  if (service.payment_done) {
    throw new ValidationError('This session is already paid.');
  }

  assertFutureSessionTime(service.scheduled_date, service.scheduled_time, service.duration);

  const collision = await collidingSession({ sessionId: sessionId, userId: service.mentor_id, date: service.scheduled_date, time: service.scheduled_time, duration: service.duration });
  if (collision) {
    throw new ValidationError(`Mentor already have session at the time you have selected e.g ${collision.date}, ${collision.time}. Please try another time slot.`);
  }

  const platformCost = calculateCost(service.duration);
  const totalAmount = Number((Number(service.cost) + platformCost).toFixed(2));

  if (totalAmount === 0) {
    throw new ValidationError('For now there is no free session booking');
  }

  if (service.order_id) {
    const existingOrder = await prisma.order.findUnique({
      where: { id: service.order_id },
      select: { status: true, public_id: true },
    });
    if (existingOrder && existingOrder.status === 'PENDING') {
      const syncResult = await syncOrderStatusFromPaytm(existingOrder.public_id);

      if (syncResult?.paytmStatus === 'TXN_SUCCESS') {
        throw new ValidationError('This session is already paid.');
      }
      if (syncResult?.paytmStatus !== 'TXN_FAILURE') {
        throw new ValidationError('A payment is already in progress for this session. Please let it be completed before retrying.');
      }
      // If TXN_FAILURE → syncOrderStatusFromPaytm marked Order FAILED & detached order_id; fall through to create a fresh order
    }
    // If FAILED → fall through and create a fresh order (old one was detached by callback handler)
  }

  let order, updatedService;
  await prisma.$transaction(async (tx) => {
    order = await tx.order.create({
      data: {
        user_id: BigInt(authUser.id),
        order_type: 'CONSULTANCY_SERVICE',
        amount: totalAmount,
        currency: service.currency,
        status: 'PENDING',
      },
    });

    updatedService = await tx.consultancy_service.update({
      where: { id: service.id },
      data: { order_id: order.id },
    });
  });

  const txnToken = await initiateTrnsctn(
    order.amount,
    order.currency,
    order.public_id,
    authUser.id,
  );

  createAuditLog({
    table_name: 'Order',
    record_id: order.id,
    action: 'CREATE',
    user_id: authUser.id,
    role: authUser.role,
    ip_address: ip,
  });

  createAuditLog({
    table_name: 'Consultancy_service',
    record_id: service.id,
    action: 'UPDATE',
    previous_data: service,
    updated_data: updatedService,
    user_id: authUser.id,
    role: authUser.role,
    ip_address: ip
  });

  return {
    txnToken,
    order_public_id: order.public_id,
    amount: order.amount // client uses this to track / display
  };
};

export {
  createServiceRequest,
  getServiceById,
  getAllServices,
  updateService,
  payBookService,
  gatAvailabilityData
};
