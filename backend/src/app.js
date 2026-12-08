require("dotenv").config();
const express = require("express");
const routes = require("./routes/checkin.routes");

const app = express();
app.use(express.json({ limit: "5mb" }));
app.use("/api/v1", routes);

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({
    status: 500,
    code: "INTERNAL_SERVER_ERROR",
    message: "Lỗi máy chủ"
  });
});

const port = Number(process.env.PORT || 3000);
app.listen(port, "0.0.0.0", () => {
  console.log(`DAU RMS PH4 backend listening on port ${port}`);
});
