const express = require("express");
const auth = require("../middleware/auth");
const controller = require("../controllers/checkin.controller");

const router = express.Router();

router.post("/checkin/scan", auth, controller.scanCheckIn);
router.post("/checkin/checkout", auth, controller.checkOut);

router.post("/issues", auth, controller.createIssue);
router.get("/issues", auth, controller.getIssues);
router.put("/issues/:id/assign", auth, controller.assignIssue);
router.put("/issues/:id/resolve", auth, controller.resolveIssue);

router.post("/ratings", auth, controller.createRating);

router.get("/admin/equipment", auth, controller.getEquipment);
router.post("/admin/equipment", auth, controller.createEquipment);
router.put("/admin/equipment/:id", auth, controller.updateEquipment);
router.delete("/admin/equipment/:id", auth, controller.deleteEquipment);

router.get("/reports/usage-statistics", auth, controller.getUsageStatistics);
router.get("/reports/issues-statistics", auth, controller.getIssueStatistics);

module.exports = router;
