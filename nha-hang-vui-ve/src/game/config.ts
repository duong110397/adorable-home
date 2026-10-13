export const GRID_WIDTH = 10;
export const GRID_HEIGHT = 7;
/** Ô cửa ra vào: khách và nhân viên mới xuất hiện ở đây, không đặt đồ được. */
export const DOOR = { x: 0, y: GRID_HEIGHT - 1 } as const;

export const START_COINS = 200;

/** Bước mô phỏng cố định. */
export const STEP_MS = 100;
/** Thời gian tối đa được mô phỏng bù khi người chơi vắng mặt. */
export const MAX_CATCHUP_MS = 30 * 60_000;

export const CUSTOMER_SPEED = 2;
export const EAT_MS = 10_000;
export const CLEAN_MS = 2_000;
export const PATIENCE_MS = 45_000;
/** Dưới ngưỡng này khách bắt đầu sốt ruột (hiện 😤). */
export const IMPATIENT_MS = 15_000;

export const BASE_SPAWN_MS = 6_000;
export const MIN_SPAWN_MS = 1_500;
export const RETRY_SPAWN_MS = 1_000;

/** Đầu bếp ngừng nấu một món khi quầy còn từ (số suất × hệ số này) trở lên. */
export const STOCK_CAP_BATCHES = 2;

export const SELL_REFUND_RATIO = 0.5;
export const SERVE_XP = 1;
/** Mỗi nhân viên cùng vai trò thuê thêm sẽ đắt hơn 50%. */
export const STAFF_PRICE_GROWTH = 0.5;
