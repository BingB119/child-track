/**
 * ============================================================
 * ChatPanel.tsx — 实时聊天面板（含语音输入 + 语音/视频通话）
 * ============================================================
 */

import React, { useState, useEffect, useCallback } from 'react';
import { App, Input, Button, Avatar, Typography, Empty, Tooltip, Popconfirm } from 'antd';
import { Virtuoso } from 'react-virtuoso';
import {
  SendOutlined,
  UserOutlined,
  AudioOutlined,
  AudioMutedOutlined,
  PhoneOutlined,
  VideoCameraOutlined,
  DeleteOutlined,
  ClearOutlined,
} from '@ant-design/icons';
import { chatWs, globalMessageBus, globalChatDeleteBus } from '../services/chatService';
import { setActiveChatPeerId } from '../services/uiBus';
import { getChatHistory, deleteChatMessage, clearChatHistory } from '../services/chatApi';
import { useAuth } from '../store/AuthContext';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useIsMobile } from '../hooks/useIsMobile';
import VoiceVideoCallModal from './VoiceVideoCallModal';
import type { ChatMessage, CallType } from '../types';
import { useTranslation } from 'react-i18next';

const { Text } = Typography;

interface ChatPanelProps {
  targetUserId: number;
  targetUserName: string;
}

const ChatPanel: React.FC<ChatPanelProps> = ({ targetUserId, targetUserName }) => {
  const { message } = App.useApp();
  const isMobile = useIsMobile();
  const { t } = useTranslation();
  const { user, accessToken } = useAuth();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [callType, setCallType] = useState<CallType | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const {
    isListening,
    transcript,
    startListening,
    stopListening,
    error: speechError,
    isSupported: isSpeechSupported,
  } = useSpeechRecognition();

  useEffect(() => {
    if (speechError) {
      message.warning(speechError);
    }
  }, [speechError, message]);

  useEffect(() => {
    if (transcript) {
      setInputText(transcript);
    }
  }, [transcript]);

  useEffect(() => {
    if (!accessToken) return;

    chatWs.connect(accessToken);

    const appendMessage = (msg: ChatMessage) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
    };

    const unsubscribeMsg = globalMessageBus.subscribe((msg) => {
      if (msg.senderId === targetUserId || msg.receiverId === targetUserId) {
        appendMessage(msg);
      }
    });

    const unsubscribeDelete = globalChatDeleteBus.subscribe((event) => {
      if (event.peerUserId !== targetUserId) return;
      if (event.type === 'MESSAGE_DELETE') {
        setMessages((prev) => prev.filter((m) => m.id !== event.messageId));
      } else if (event.type === 'CHAT_CLEAR') {
        setMessages([]);
      }
    });

    getChatHistory(targetUserId, { page: 0, size: 50 })
      .then((res) => {
        if (res.code === 200 && res.data) {
          setMessages(res.data);
        }
      })
      .catch(console.error);

    setActiveChatPeerId(targetUserId);
    return () => {
      setActiveChatPeerId(null);
      unsubscribeMsg();
      unsubscribeDelete();
    };
  }, [accessToken, targetUserId]);

  const handleSend = useCallback(() => {
    if (!inputText.trim() || !user) return;

    if (isListening) stopListening();

    setSending(true);

    const sent = chatWs.send({
      receiverId: targetUserId,
      content: inputText.trim(),
      type: 'TEXT',
    });

    if (!sent) {
      message.info(t('chat.sendQueued'));
    }

    setInputText('');
    setSending(false);
  }, [inputText, targetUserId, user, isListening, stopListening]);

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const toggleSpeech = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening(inputText.trim());
    }
  }, [isListening, inputText, startListening, stopListening]);

  const handleDeleteMessage = useCallback(
    async (messageId: string) => {
      if (messageId.startsWith('local-')) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
        return;
      }

      setDeletingId(messageId);
      try {
        const res = await deleteChatMessage(messageId);
        if (res.code === 200) {
          setMessages((prev) => prev.filter((m) => m.id !== messageId));
          message.success(t('chat.deleteSuccess'));
        }
      } catch {
        message.error(t('chat.deleteFailed'));
      } finally {
        setDeletingId(null);
      }
    },
    [message, t]
  );

  const handleClearHistory = useCallback(async () => {
    setClearing(true);
    try {
      const res = await clearChatHistory(targetUserId);
      if (res.code === 200) {
        setMessages([]);
        message.success(t('chat.clearSuccess'));
      }
    } catch {
      message.error(t('chat.deleteFailed'));
    } finally {
      setClearing(false);
    }
  }, [targetUserId, message, t]);

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
  };

  return (
    <div className="chat-panel-root">
      <div className="chat-panel-header">
        <span className="chat-panel-header-title">{t('chat.withUser', { name: targetUserName })}</span>
        <div className="chat-panel-header-actions">
          {messages.length > 0 && (
            <Popconfirm
              title={t('chat.clearHistoryConfirm', { name: targetUserName })}
              onConfirm={handleClearHistory}
              okText={t('common.confirm')}
              cancelText={t('common.cancel')}
            >
              <Tooltip title={t('chat.clearHistory')}>
                <Button
                  shape="circle"
                  size={isMobile ? 'small' : 'middle'}
                  icon={<ClearOutlined />}
                  loading={clearing}
                  className="chat-clear-btn"
                />
              </Tooltip>
            </Popconfirm>
          )}
          <Tooltip title={t('chat.voiceCall')}>
            <Button
              shape="circle"
              size={isMobile ? 'small' : 'middle'}
              icon={<PhoneOutlined />}
              onClick={() => setCallType('voice')}
              className="chat-call-btn chat-call-btn-voice"
            />
          </Tooltip>
          <Tooltip title={t('chat.videoCall')}>
            <Button
              shape="circle"
              size={isMobile ? 'small' : 'middle'}
              icon={<VideoCameraOutlined />}
              onClick={() => setCallType('video')}
              className="chat-call-btn chat-call-btn-video"
            />
          </Tooltip>
        </div>
      </div>

      <div className="chat-panel-messages">
        {messages.length === 0 ? (
          <div className="chat-panel-empty-wrap">
            <Empty description={t('chat.noMessages')} className="chat-panel-empty" />
          </div>
        ) : (
          <Virtuoso
            className="chat-panel-virtuoso"
            style={{ height: '100%' }}
            data={messages}
            followOutput="auto"
            initialTopMostItemIndex={messages.length - 1}
            itemContent={(_index, msg) => {
              const isSelf = msg.senderId === user?.id;
              return (
                <div className={`chat-row${isSelf ? ' self' : ''}`}>
                  <div className={`chat-bubble-wrap${isSelf ? ' self' : ''}`}>
                    <Avatar
                      icon={<UserOutlined />}
                      size={isMobile ? 32 : 40}
                      className={`chat-bubble-avatar${isSelf ? ' avatar-self' : ' avatar-peer'}`}
                    />
                    <div className="chat-bubble-content">
                      <div className={`chat-bubble${isSelf ? ' self' : ''}`}>{msg.content}</div>
                      <div className={`chat-bubble-meta${isSelf ? ' self' : ''}`}>
                        <Text type="secondary" className={`chat-bubble-time${isSelf ? ' self' : ''}`}>
                          {formatTime(msg.timestamp)}
                        </Text>
                        <Popconfirm
                          title={t('chat.deleteMessageConfirm')}
                          onConfirm={() => handleDeleteMessage(msg.id)}
                          okText={t('common.confirm')}
                          cancelText={t('common.cancel')}
                        >
                          <Button
                            type="text"
                            size="small"
                            icon={<DeleteOutlined />}
                            loading={deletingId === msg.id}
                            className="chat-delete-btn"
                            aria-label={t('chat.deleteMessage')}
                          />
                        </Popconfirm>
                      </div>
                    </div>
                  </div>
                </div>
              );
            }}
          />
        )}
      </div>

      <div className="chat-panel-input">
        {isSpeechSupported ? (
          <Tooltip title={isListening ? t('chat.voiceStop') : t('chat.voiceInput')}>
            <Button
              shape="circle"
              icon={isListening ? <AudioMutedOutlined /> : <AudioOutlined />}
              onClick={toggleSpeech}
              aria-label={isListening ? t('chat.voiceStop') : t('chat.voiceInput')}
              className={`chat-voice-btn${isListening ? ' listening' : ''}`}
            />
          </Tooltip>
        ) : (
          <Tooltip title={t('chat.voiceUnsupported')}>
            <Button shape="circle" icon={<AudioOutlined />} disabled />
          </Tooltip>
        )}

        <Input
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={handleKeyPress}
          placeholder={isListening ? t('chat.listening') : t('chat.placeholder')}
          className="chat-panel-input-field"
        />

        <Button
          type="primary"
          icon={<SendOutlined />}
          onClick={handleSend}
          loading={sending}
          disabled={!inputText.trim()}
          className="chat-panel-send-btn"
        >
          {!isMobile && t('chat.send')}
        </Button>
      </div>

      {callType && (
        <VoiceVideoCallModal
          open={true}
          callType={callType}
          targetUserId={targetUserId}
          targetName={targetUserName}
          onClose={() => setCallType(null)}
        />
      )}
    </div>
  );
};

export default ChatPanel;
