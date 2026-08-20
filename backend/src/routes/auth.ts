import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { sendSms } from "../lib/notify.js";
import { issueTokens, rotateRefresh } from "../services/tokens.js";

const OTP_TTL_MS = 5 * 60 * 1000;
const phoneSchema = z.string().min(8).max(20);

function genOtp() {
  return String(Math.floor(1000 + Math.random() * 9000)); // 4-digit
}

// Same person, different formatting — "+91 98765 43210", "+91 9876543210"
// and "9876543210" all resolve to one account. Used both to recognize a
// returning login and to detect a sign-up conflict.
async function findUserByPhone(phone: string) {
  const exact = await prisma.user.findUnique({ where: { phone } });
  if (exact) return exact;
  const digits = phone.replace(/\D/g, "").slice(-10);
  if (digits.length !== 10) return null;
  return prisma.user.findFirst({ where: { phone: { endsWith: digits } } });
}

function findUserByName(name: string) {
  return prisma.user.findFirst({ where: { name: { equals: name.trim(), mode: "insensitive" } } });
}

export default async function authRoutes(app: FastifyInstance) {
  // Request OTP (signup passes a name; login omits it).
  app.post("/otp/request", async (req, reply) => {
    const body = z.object({ phone: phoneSchema, name: z.string().min(1).optional() }).parse(req.body);

    // Sign-up: reject a taken phone or name before an OTP is even sent — no
    // point spending an SMS on a signup that can't succeed.
    if (body.name) {
      const [phoneTaken, nameTaken] = await Promise.all([findUserByPhone(body.phone), findUserByName(body.name)]);
      if (phoneTaken) return reply.code(409).send({ error: "An account with this phone number already exists. Please log in instead." });
      if (nameTaken) return reply.code(409).send({ error: "That name is already taken. Please use a different name." });
    }

    const code = genOtp();
    await prisma.otpRequest.create({
      data: {
        phone: body.phone,
        code,
        name: body.name ?? null,
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
      },
    });
    await sendSms(body.phone, `Your Arogya code is ${code}. Valid 5 minutes.`);

    // Show the code on screen until a real SMS gateway is configured. Once you set
    // SMS_PROVIDER (e.g. msg91), it's delivered by SMS and no longer revealed here.
    const devReveal = !process.env.SMS_PROVIDER;
    return reply.send({ ok: true, ...(devReveal ? { devCode: code } : {}) });
  });

  // Verify OTP → create user if new → issue tokens.
  app.post("/otp/verify", async (req, reply) => {
    const body = z
      .object({ phone: phoneSchema, code: z.string().length(4), role: z.enum(["patient", "pharmacist"]).optional() })
      .parse(req.body);

    const otp = await prisma.otpRequest.findFirst({
      where: { phone: body.phone, consumed: false },
      orderBy: { createdAt: "desc" },
    });
    if (!otp) return reply.code(400).send({ error: "No OTP requested" });
    if (otp.expiresAt < new Date()) return reply.code(400).send({ error: "Code expired" });
    if (otp.attempts >= 5) return reply.code(429).send({ error: "Too many attempts" });

    if (otp.code !== body.code) {
      await prisma.otpRequest.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      return reply.code(401).send({ error: "Incorrect code" });
    }

    await prisma.otpRequest.update({ where: { id: otp.id }, data: { consumed: true } });

    const isSignup = !!otp.name;
    let user = await findUserByPhone(body.phone);

    if (isSignup) {
      // Re-check at verify time too (defense in depth — e.g. two sign-up
      // attempts for the same phone racing within the same OTP window). A
      // sign-up NEVER silently logs into or merges with an existing account;
      // it errors instead.
      if (user) return reply.code(409).send({ error: "An account with this phone number already exists. Please log in instead." });
      if (await findUserByName(otp.name!)) {
        return reply.code(409).send({ error: "That name is already taken. Please use a different name." });
      }
    }

    const isNew = !user;
    if (!user) {
      user = await prisma.user.create({
        data: {
          phone: body.phone,
          name: otp.name?.trim() || "New user",
          role: body.role ?? "patient",
          profile: body.role === "pharmacist" ? undefined : { create: {} },
        },
      });
    }

    const tokens = await issueTokens(app, user);
    return reply.send({
      ...tokens,
      isNew, // lets the app route to onboarding (new) vs straight home (existing)
      user: { id: user.id, name: user.name, role: user.role, phone: user.phone, pharmacyId: user.pharmacyId },
    });
  });

  app.post("/token/refresh", async (req, reply) => {
    const body = z.object({ refreshToken: z.string() }).parse(req.body);
    const tokens = await rotateRefresh(app, body.refreshToken);
    if (!tokens) return reply.code(401).send({ error: "Invalid refresh token" });
    return reply.send(tokens);
  });

  app.post("/logout", async (req, reply) => {
    const body = z.object({ refreshToken: z.string().optional() }).parse(req.body ?? {});
    if (body.refreshToken) {
      await prisma.refreshToken.deleteMany({ where: { token: body.refreshToken } });
    }
    return reply.send({ ok: true });
  });
}