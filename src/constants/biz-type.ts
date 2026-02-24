/**
 * 业务类型枚举 - 用于状态配置
 * 限制可配置状态的业务类型
 */
export const BizType = {
  SKU: "SKU",
  LOCATION: "LOCATION",
  INBOUND_ORDER: "INBOUND_ORDER",
  OUTBOUND_ORDER: "OUTBOUND_ORDER",
} as const;

export type BizType = (typeof BizType)[keyof typeof BizType];

/**
 * 所有合法的业务类型列表
 */
export const BIZ_TYPE_LIST = Object.values(BizType);

/**
 * 校验是否为合法的业务类型
 */
export function isValidBizType(value: string): value is BizType {
  return BIZ_TYPE_LIST.includes(value as BizType);
}
