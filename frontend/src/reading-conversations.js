(function exposeReadingConversationAdapter(global) {
  const endpoint = '/api/conversations';
  global.readingConversations = [];
  global.readingConversationsError = '';

  function validConversation(value) {
    return value && typeof value.sessionId === 'string' && typeof value.title === 'string' &&
      Array.isArray(value.messages) && value.messages.every((message) =>
        message && typeof message.id === 'string' && ['user', 'assistant'].includes(message.role) &&
        typeof message.content === 'string');
  }

  global.loadReadingConversations = async function loadReadingConversations() {
    const response = await fetch(endpoint, { cache: 'no-store' });
    if (!response.ok) throw new Error('阅读对话暂时无法读取。');
    const payload = await response.json();
    const items = Array.isArray(payload) ? payload : payload.conversations;
    if (!Array.isArray(items) || !items.every(validConversation)) throw new Error('阅读对话数据格式无效。');
    return items.map((conversation) => ({ ...conversation, messages: conversation.messages.map((message) => ({ ...message })) }));
  };
})(window);
