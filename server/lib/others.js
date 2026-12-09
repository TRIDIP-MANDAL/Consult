import nodemailer from "nodemailer";
import twilio from "twilio";
import prisma from "../model/db.js";

const accountSid = process.env.TWILIO_ACNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;
const twilioClient = twilio(accountSid, authToken);

const sendMail = async (to, subject, text, html = null) => {
    try {
        const transporter = nodemailer.createTransport({
            service: "gmail",
            auth: {
                user: process.env.OUR_MAIL,
                pass: process.env.OUR_MAIL_PASSWD
            }
        });

        const info = await transporter.sendMail({
            from: `"Vriddhi" <${process.env.OUR_MAIL}>`,
            to,
            subject,
            text,
            ...(html && { html })
        });
        console.log("mail sent ", text)
        return { success: true, info };
    } catch (error) {
        console.error("Error sending mail:", error);
        return { success: false, error: error.message };
    }
};

const sendSMS = async (to, body) => {
    try {
        const sms = await twilioClient.messages.create({
            body,
            from: process.env.TWILIO_SENDER_PH_NO,
            to
        });
        console.log("sms sent ", body)
        
        if (!sms.sid) {
            return { success: false, message: "Unable to send SMS" };
        }
        return { success: true, sid: sms.sid };
    } catch (error) {
        console.error("Error sending SMS:", error);
        return { success: false, error: error.message };
    }
};

const purifyObject = (obj) => {
   Object.keys(obj).forEach((key) => {
      if (obj[key] === "") delete obj[key];
   })
}

const createAuditLog = async ({ 
    table_name,
    record_id,
    action, // 'CREATE', 'UPDATE', 'DELETE'
    previous_data = null,
    updated_data = null,
    user_id = null,
    role = null,
    ip_address = null,
    device = null
}) => {
    try {
        // If we are in a transaction, we use tx. If not, we use prisma.
        await prisma.auditLog.create({
            data: {
                table_name,
                record_id: BigInt(record_id),
                action,
                previous_data,
                updated_data,
                user_id: user_id ? BigInt(user_id) : null,
                role,
                ip_address,
                device
            }
        });
    } catch (err) {
        console.error("Error while creating audit log", err.message);
    }
}

const normalizeName = (name) => {
  if (!name) return '';

  return name
    .normalize('NFD')                   // 1. Decompose accents
    .replace(/[\u0300-\u036f]/g, '')     // 2. Strip accent marks
    .toLowerCase()                       // 3. Lowercase
    .replace(/[()[\]{}<>]/g, ' ')        // 4. Remove brackets/parens
    .replace(/[^\w\s']/g, ' ')           // 5. Remove special characters (keep apostrophes)
    .replace(/\s+/g, ' ')                // 6. Collapse multiple spaces
    .trim();                             // 7. Trim edges
};

const calculateCost = (minutes) => {
  if (!minutes) {
    throw new Error('Unable to calculate cost including platform charges');
  }
  
  const participants = 2; // 1:1 call (mentor + user)
  const durationMinutes = Number(minutes);

  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    throw new Error(`Invalid call duration for cost calculation: ${minutes}`);
  }

  const usdRatePerMin = parseFloat(process.env.VIDEOSDK_CUSTOM_USD_RATE_PER_MIN_PER_PARTCPNT);
  const usdToInrRate = parseFloat(process.env.VIDEOSDK_CUSTOM_USD_TO_INR_RATE_DURING_TOP_UP);
  const othersCostPerMin = parseFloat(process.env.OTHERS_COST_PER_MINUTE);

  if (
    !Number.isFinite(usdRatePerMin) ||
    !Number.isFinite(usdToInrRate) ||
    !Number.isFinite(othersCostPerMin)
  ) {
    throw new Error('Call cost environment variables are missing or invalid.');
  }

  const videoSdkCostWithGst =
    participants * durationMinutes * usdRatePerMin * usdToInrRate * 1.18;
  const othersCost = othersCostPerMin * durationMinutes;
  return Number(((videoSdkCostWithGst + othersCost)*1.025).toFixed(2));//1.025 included for (transaction  charge + GST)
};

export { purifyObject, sendMail, sendSMS, createAuditLog, normalizeName, calculateCost };