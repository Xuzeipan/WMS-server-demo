import { Router } from "express";
import { healthRouter } from "./health.js";
import { authRouter, mountMeAlias } from "./auth.js";
import { baseRouter } from "./base.js";
import { inboundRouter } from "./inbound.js";
import { inventoryRouter } from "./inventory.js";
import { systemRouter } from "./system.js";
import { outboundRouter } from "./outbound.js";
import { dashboardRouter } from "./dashboard.js";
import { notificationRouter } from "./notifications.js";
import { roleRouter } from "./roles.js";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/", baseRouter);
apiRouter.use("/base", baseRouter);
apiRouter.use("/", inboundRouter);
apiRouter.use("/", inventoryRouter);
apiRouter.use("/", roleRouter);
apiRouter.use("/", systemRouter);
apiRouter.use("/", outboundRouter);
apiRouter.use("/dashboard", dashboardRouter);
apiRouter.use("/", notificationRouter);

// 注册 /api/me 别名
mountMeAlias(apiRouter);
