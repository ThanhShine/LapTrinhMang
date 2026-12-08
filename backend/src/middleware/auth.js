const jwt = require("jsonwebtoken");

module.exports = function auth(req, res, next) {
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : null;

  if (token) {
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET || "change-this-secret");
      req.user.id = req.user.id || req.user.user_id;
      return next();
    } catch (_error) {
      return res.status(401).json({
        status: 401,
        code: "UNAUTHORIZED",
        message: "Access token không hợp lệ hoặc đã hết hạn"
      });
    }
  }

  const demoUserId = Number(req.headers["x-user-id"]);
  if (demoUserId > 0) {
    req.user = { id: demoUserId };
    return next();
  }

  return res.status(401).json({
    status: 401,
    code: "UNAUTHORIZED",
    message: "Thiếu access token"
  });
};
