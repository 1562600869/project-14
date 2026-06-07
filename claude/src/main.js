import React, { useState } from 'react';
import { SwipeableCard } from './SwipeableCard';

interface CardItem {
  id: number;
  title: string;
  desc: string;
  completed: boolean;
}

const initialItems: CardItem[] = [
  { id: 1, title: '完成项目方案', desc: '整理需求文档并输出设计方案', completed: false },
  { id: 2, title: '代码评审', desc: '审查 PR #42 的前端改动', completed: false },
  { id: 3, title: '修复登录问题', desc: '用户反馈微信登录偶现失败', completed: false },
  { id: 4, title: '更新依赖版本', desc: '升级 React 到最新稳定版', completed: false },
  { id: 5, title: '编写单元测试', desc: '为 SwipeableCard 组件补充测试', completed: false },
];

export function MainComponent() {
  const [items, setItems] = useState<CardItem[]>(initialItems);

  const handleDelete = (id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleComplete = (id: number) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, completed: true } : item)),
    );
  };

  return (
    <div style={{ maxWidth: 420, margin: '0 auto', padding: '16px' }}>
      <h2 style={{ fontSize: 20, marginBottom: 16, color: '#333' }}>
        任务列表
      </h2>
      <p style={{ fontSize: 13, color: '#999', marginBottom: 12 }}>
        ← 左滑删除 &nbsp;|&nbsp; 右滑标记完成 →
      </p>

      {items.length === 0 && (
        <div style={{ textAlign: 'center', color: '#999', padding: 40 }}>
          所有任务已清空
        </div>
      )}

      {items.map((item) => (
        <SwipeableCard
          key={item.id}
          onDelete={() => handleDelete(item.id)}
          onComplete={() => handleComplete(item.id)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 20,
                height: 20,
                borderRadius: '50%',
                border: item.completed ? 'none' : '2px solid #ccc',
                background: item.completed ? '#34c759' : 'transparent',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                fontSize: 12,
              }}
            >
              {item.completed && '✓'}
            </div>
            <div>
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 500,
                  color: item.completed ? '#999' : '#333',
                  textDecoration: item.completed ? 'line-through' : 'none',
                }}
              >
                {item.title}
              </div>
              <div style={{ fontSize: 13, color: '#999', marginTop: 4 }}>
                {item.desc}
              </div>
            </div>
          </div>
        </SwipeableCard>
      ))}
    </div>
  );
}

export default MainComponent;
