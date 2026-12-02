import React from 'react';
import { ChatPanelContent } from '../components/ChatDrawer';

export const ChatPage: React.FC = () => {
  return (
    <div className="sw-card rounded-2xl overflow-hidden max-w-4xl mx-auto">
      <ChatPanelContent />
    </div>
  );
};
