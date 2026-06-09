// ============================================================
//  validate.js — express-validator 校验结果统一处理
// ============================================================
//
// 【用途】
//   配合 express-validator 的校验规则链使用，
//   当校验失败时统一返回 400 响应，避免每个路由重复写错误处理。
//
// 【用法示例】
//   router.post('/login', [
//     body('phone').isMobilePhone('zh-CN').withMessage('手机号格式不正确'),
//     body('code').isLength({ min: 6, max: 6 }).withMessage('验证码为6位数字'),
//   ], handleValidationErrors, async (req, res) => { ... });

const { validationResult } = require('express-validator');

/**
 * 统一处理 express-validator 的校验错误
 * 校验失败时返回 { code: 400, message: '第一个错误信息', data: null }
 */
function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      code: 400,
      message: errors.array()[0].msg,
      data: null,
    });
  }
  next();
}

module.exports = { handleValidationErrors };
