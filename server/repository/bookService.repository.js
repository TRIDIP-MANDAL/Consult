import prisma from '../model/db.js';

const findMentorById = async (mentorId) => {
  return prisma.mentor.findUnique({
    where: { id: BigInt(mentorId) },
    select: {
      active_mentor: true,
      user: { select: { email: true } }
    }
  });
};

const findUserEmailById = async (userId) => {
  return prisma.users.findUnique({
    where: { id: BigInt(userId) },
    select: { email: true }
  });
};

const createService = async (data) => {
  return prisma.consultancy_service.create({ data });
};

const findServiceById = async (id) => {
  return prisma.consultancy_service.findUnique({
    where: { id: BigInt(id) },
    include: {
      mentorRef: { select: { id: true, full_name: true, image: true } },
      userRef: { select: { id: true, full_name: true, image: true } },
    }
  });
};

const findAllServices = async ({ where, page, limit }) => {
  return prisma.consultancy_service.findMany({
    where,
    orderBy: { created_at: 'desc' },
    skip: (page - 1) * limit,
    take: limit,
    select: {
      id: true,
      cost: true,
      currency: true,
      scheduled_date: true,
      scheduled_time: true,
      status: true,
      mentorRef: { select: { full_name: true, image: true } },
      userRef: { select: { full_name: true, image: true } },
    }
  });
};

const findServicesByFilter = async ( userId )=>{
  return prisma.consultancy_service.findMany({
    where:{
      OR:[
        {mentor_id:BigInt(userId)},
        {user_id:BigInt(userId)}
      ],
      // less than 2 months days
      scheduled_date: {
        gte: new Date(),
        lt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
      },
    },
    select:{
      status:true,
      scheduled_date:true,
      scheduled_time:true,
      duration:true
    }
  })
};

const findServiceByIdSimple = async (id) => {
  return prisma.consultancy_service.findUnique({ where: { id: BigInt(id) } });
};

const updateService = async (id, data) => {
  return prisma.consultancy_service.update({
    where: { id: BigInt(id) },
    data
  });
};


// ─── updateServiceOrderId ─────────────────────────────────────────────────────
// Links (or unlinks) an Order to a Consultancy_service row.
// Used in pay-and-book (set order_id) and cleanup/retry (null it out).

const updateServiceOrderId = async (serviceId, orderId) => {
    return prisma.consultancy_service.update({
        where: { id: BigInt(serviceId) },
        data: { order_id: orderId ? BigInt(orderId) : null },
    });
};

export {
  findMentorById,
  findUserEmailById,
  createService,
  findServiceById,
  findServiceByIdSimple,
  findAllServices,
  updateService,
  updateServiceOrderId,
  findServicesByFilter
};

