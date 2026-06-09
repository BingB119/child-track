/**
 * ============================================================
 * AiChatPanel.tsx — AI 智能问答面板
 * ============================================================
 */

import React, { useState, useRef, useEffect } from 'react';
import { Input, Button, Avatar, Typography, Spin } from 'antd';
import { SendOutlined, RobotOutlined, UserOutlined } from '@ant-design/icons';
import { chatWithAI } from '../services/aiService';
import { useIsMobile } from '../hooks/useIsMobile';
import type { AiMessage } from '../types';
import { useTranslation } from 'react-i18next';

const { Text } = Typography;

const AiChatPanel: React.FC = () => {
  const isMobile = useIsMobile();
  const { t, i18n } = useTranslation();
  const [messages, setMessages] = useState<AiMessage[]>([
    { role: 'assistant', content: t('ai.welcome') },
  ]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMessages([{ role: 'assistant', content: t('ai.welcome') }]);
  }, [i18n.language, t]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const handleSend = async () => {
    const text = inputText.trim();
    if (!text || loading) return;

    const userMsg: AiMessage = { role: 'user', content: text };
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setLoading(true);

    try {
      const history = messages
        .filter((_, i) => i > 0)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const res = await chatWithAI(text, history);
      const reply =
        res.code === 200 && res.data?.reply ? res.data.reply : t('ai.errorReply');

      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
    } catch {
      setMessages((prev) => [...prev, { role: 'assistant', content: t('ai.networkError') }]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const formatTime = () => {
    const d = new Date();
    return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
  };

  return (
    <div className="chat-panel-root ai-chat-panel">
      <div className="chat-panel-header">
        <RobotOutlined className="ai-chat-panel-icon" />
        <span className="chat-panel-header-title">{t('ai.panelTitle')}</span>
      </div>

      <div ref={listRef} className="chat-panel-messages ai-chat-messages">
        {messages.map((msg, idx) => {
          const isUser = msg.role === 'user';
          return (
            <div key={idx} className={`chat-row${isUser ? ' self' : ''}`}>
              <div className={`chat-bubble-wrap${isUser ? ' self' : ''}`}>
                <Avatar
                  icon={isUser ? <UserOutlined /> : <RobotOutlined />}
                  size={isMobile ? 32 : 40}
                  className={`chat-bubble-avatar${isUser ? ' avatar-self' : ' avatar-ai'}`}
                />
                <div className="chat-bubble-content">
                  <div className={`chat-bubble${isUser ? ' self' : ''} ai-bubble`}>{msg.content}</div>
                  <Text type="secondary" className={`chat-bubble-time${isUser ? ' self' : ''}`}>
                    {formatTime()}
                  </Text>
                </div>
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="ai-thinking-row">
            <Avatar
              icon={<RobotOutlined />}
              size={isMobile ? 32 : 40}
              className="chat-bubble-avatar avatar-ai"
            />
            <div className="chat-bubble ai-bubble ai-thinking-bubble">
              <Spin size="small" />
              <Text type="secondary" className="ai-thinking-text">
                {t('ai.thinking')}
              </Text>
            </div>
          </div>
        )}
      </div>

      <div className="chat-panel-input">
        <Input
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={t('ai.placeholder')}
          disabled={loading}
          className="chat-panel-input-field"
        />
        <Button
          type="primary"
          icon={<SendOutlined />}
          onClick={handleSend}
          loading={loading}
          disabled={!inputText.trim()}
          className="chat-panel-send-btn"
        >
          {!isMobile && t('ai.send')}
        </Button>
      </div>
    </div>
  );
};

export default AiChatPanel;
