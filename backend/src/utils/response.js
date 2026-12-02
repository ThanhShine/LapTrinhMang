function sendSuccess(res, data = null, message = 'Thành công', status = 200) {
  return res.status(status).json({
    status,
    success: true,
    message,
    data
  });
}

function sendError(res, status = 400, message = 'Đã xảy ra lỗi', code = null, errors = null) {
  const payload = {
    status,
    success: false,
    message,
    data: null
  };
  if (code) payload.code = code;
  if (errors) payload.errors = errors;
  return res.status(status).json(payload);
}

function buildPagination(page, limit, totalItems) {
  const safeLimit = Math.max(1, Number(limit) || 20);
  const safePage = Math.max(1, Number(page) || 1);
  const total = Number(totalItems) || 0;
  return {
    page: safePage,
    limit: safeLimit,
    total_items: total,
    total_pages: Math.max(1, Math.ceil(total / safeLimit))
  };
}

module.exports = { sendSuccess, sendError, buildPagination };
