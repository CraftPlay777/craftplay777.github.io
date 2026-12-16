import { Router, type IRouter } from "express";
import healthRouter from "./health";
import mapaDiagnosticRouter from "./mapa-diagnostic";

const router: IRouter = Router();

router.use(healthRouter);
router.use(mapaDiagnosticRouter);

export default router;
