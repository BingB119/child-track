/**
 * 用户资料编辑（昵称）
 */
import React, { useState } from 'react';
import { Modal, Form, Input, App, Avatar, Button } from 'antd';
import { UserOutlined, EditOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../store/AuthContext';
import { updateProfile } from '../services/authService';
import type { User } from '../types';

interface ProfileSettingsProps {
  compact?: boolean;
}

const ProfileSettings: React.FC<ProfileSettingsProps> = ({ compact }) => {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const { user, updateUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [form] = Form.useForm<{ nickname: string }>();

  const openModal = () => {
    form.setFieldsValue({ nickname: user?.nickname || '' });
    setOpen(true);
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);
      const res = await updateProfile({ nickname: values.nickname.trim() });
      if (res.code === 200 && res.data) {
        updateUser(res.data as User);
        message.success(t('profile.saved'));
        setOpen(false);
      } else {
        message.error(res.message || t('profile.saveFailed'));
      }
    } catch {
      /* 表单校验失败 */
    } finally {
      setLoading(false);
    }
  };

  if (!user) return null;

  return (
    <>
      {compact ? (
        <Button type="text" icon={<EditOutlined />} onClick={openModal} aria-label={t('profile.edit')} />
      ) : (
        <Button type="text" icon={<UserOutlined />} onClick={openModal}>
          {user.nickname || user.phone}
        </Button>
      )}
      <Modal
        title={t('profile.title')}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={handleSave}
        confirmLoading={loading}
        destroyOnHidden
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <Avatar size={48} src={user.avatar || undefined} icon={<UserOutlined />} />
          <span style={{ color: 'var(--color-text-secondary)', fontSize: 13 }}>{user.phone}</span>
        </div>
        <Form form={form} layout="vertical">
          <Form.Item
            name="nickname"
            label={t('profile.nickname')}
            rules={[
              { required: true, message: t('profile.nicknameRequired') },
              { max: 20, message: t('profile.nicknameMax') },
            ]}
          >
            <Input placeholder={t('profile.nicknamePlaceholder')} maxLength={20} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};

export default ProfileSettings;
