import { Router } from "express";
import * as ctrl from "./auth.controller";
import { requireAuth } from "../../middleware/require-auth";

export const authRoutes = Router();

authRoutes.post("/admin/login", ctrl.adminLogin);
authRoutes.post("/user/request-otp", ctrl.requestOtp);
authRoutes.post("/user/verify-otp", ctrl.verifyOtp);
authRoutes.post("/logout", ctrl.logout);
authRoutes.get("/me", requireAuth(), ctrl.me);
