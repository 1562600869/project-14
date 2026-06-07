import React, { useState, useRef, useCallback } from 'react';
import './SwipeableCard.css';

export interface SwipeableCardProps {
  /** 卡片内容 */
  children: React.ReactNode;
  /** 左滑删除回调 */
  onDelete?: () => void;
  /** 右滑标记完成回调 */
  onComplete?: () => void;
  /** 触发操作的滑动距离阈值（px），默认 80 */
  actionThreshold?: number;
  /** 阻尼效果的最大位移（px），默认 200 */
  maxOffset?: number;
}

/**
 * 可左右滑动的卡片组件
 * - 左滑露出"删除"按钮
 * - 右滑露出"标记完成"按钮
 * - 滑动跟随手指并带有阻尼感
 */
export function SwipeableCard({
  children,
  onDelete,
  onComplete,
  actionThreshold = 80,
  maxOffset = 200,
}: SwipeableCardProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const swipingRef = useRef(false);
  const directionLockedRef = useRef(false);
  const isHorizontalRef = useRef(false);

  // 阻尼函数：位移越大，跟手比例越低
  const applyDamping = useCallback(
    (rawOffset: number): number => {
      const sign = rawOffset > 0 ? 1 : -1;
      const abs = Math.abs(rawOffset);
      // 双曲正切阻尼：小位移近似线性，大位移趋近上限
      return sign * maxOffset * Math.tanh(abs / maxOffset);
    },
    [maxOffset],
  );

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    const touch = e.touches[0];
    startXRef.current = touch.clientX;
    startYRef.current = touch.clientY;
    swipingRef.current = true;
    directionLockedRef.current = false;
    isHorizontalRef.current = false;
    setIsAnimating(false);
  }, []);

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!swipingRef.current) return;

      const touch = e.touches[0];
      const deltaX = touch.clientX - startXRef.current;
      const deltaY = touch.clientY - startYRef.current;

      // 方向锁定：首次移动超过 5px 时判断水平/垂直
      if (!directionLockedRef.current) {
        if (Math.abs(deltaX) > 5 || Math.abs(deltaY) > 5) {
          directionLockedRef.current = true;
          isHorizontalRef.current = Math.abs(deltaX) > Math.abs(deltaY);
        }
        return;
      }

      // 垂直滑动时不处理
      if (!isHorizontalRef.current) return;

      e.preventDefault();
      setOffsetX(applyDamping(deltaX));
    },
    [applyDamping],
  );

  const handleTouchEnd = useCallback(() => {
    if (!swipingRef.current) return;
    swipingRef.current = false;
    setIsAnimating(true);

    if (offsetX < -actionThreshold && onDelete) {
      // 左滑超过阈值 → 滑出屏幕后触发删除
      setOffsetX(-window.innerWidth);
      setTimeout(() => onDelete(), 300);
    } else if (offsetX > actionThreshold && onComplete) {
      // 右滑超过阈值 → 滑出屏幕后触发完成
      setOffsetX(window.innerWidth);
      setTimeout(() => onComplete(), 300);
    } else {
      // 未达阈值 → 回弹
      setOffsetX(0);
    }
  }, [offsetX, actionThreshold, onDelete, onComplete]);

  // 根据滑动方向计算背景操作区透明度
  const actionOpacity = Math.min(Math.abs(offsetX) / actionThreshold, 1);

  return (
    <div className="swipeable-card-wrapper">
      {/* 右滑时露出的"标记完成"背景 */}
      <div
        className="swipeable-card-action swipeable-card-action--complete"
        style={{ opacity: offsetX > 0 ? actionOpacity : 0 }}
      >
        <span className="swipeable-card-action__text">标记完成</span>
      </div>

      {/* 左滑时露出的"删除"背景 */}
      <div
        className="swipeable-card-action swipeable-card-action--delete"
        style={{ opacity: offsetX < 0 ? actionOpacity : 0 }}
      >
        <span className="swipeable-card-action__text">删除</span>
      </div>

      {/* 前景卡片 */}
      <div
        className="swipeable-card-content"
        style={{
          transform: `translateX(${offsetX}px)`,
          transition: isAnimating ? 'transform 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94)' : 'none',
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        {children}
      </div>
    </div>
  );
}

export default SwipeableCard;
