import { get, all, run, tx } from '../db.js';

// Eén gesprek per klant–aanbieder-paar. Statuswijzigingen van bestellingen
// komen als automatisch bericht (sender_id NULL) in hetzelfde gesprek.

export function ensureConversation(customerId, providerId) {
  run('INSERT OR IGNORE INTO conversations (customer_id, provider_id) VALUES (?, ?)', customerId, providerId);
  return get('SELECT id FROM conversations WHERE customer_id = ? AND provider_id = ?', customerId, providerId).id;
}

const CONVERSATION_SQL = `
  SELECT c.*, p.user_id AS provider_user_id, p.display_name AS provider_name, u.name AS customer_name
    FROM conversations c
    JOIN providers p ON p.id = c.provider_id
    JOIN users u ON u.id = c.customer_id`;

function withRole(conv, userId) {
  if (!conv) return null;
  const role = conv.customer_id === userId ? 'customer' : conv.provider_user_id === userId ? 'provider' : null;
  if (!role) return null;
  return {
    ...conv,
    role,
    otherName: role === 'customer' ? conv.provider_name : conv.customer_name,
    readId: role === 'customer' ? conv.customer_read_id : conv.provider_read_id,
  };
}

/** Het gesprek, maar alleen als deze gebruiker er deelnemer van is. */
export const conversationFor = (user, id) => withRole(get(`${CONVERSATION_SQL} WHERE c.id = ?`, id), user.id);

export function markRead(conv, messageId) {
  const column = conv.role === 'customer' ? 'customer_read_id' : 'provider_read_id';
  run(`UPDATE conversations SET ${column} = MAX(${column}, ?) WHERE id = ?`, messageId, conv.id);
}

/**
 * @param senderId gebruiker, of null voor een automatisch statusbericht
 * @param actorId wie de actie deed; die hoeft zijn eigen statusbericht niet als ongelezen te zien
 */
export function addMessage(conversationId, senderId, body, { orderId = null, requestId = null, actorId = senderId } = {}) {
  return tx(() => {
    const id = run(
      'INSERT INTO messages (conversation_id, sender_id, order_id, request_id, body) VALUES (?, ?, ?, ?, ?)',
      conversationId, senderId, orderId, requestId, body,
    ).lastInsertRowid;
    run(`UPDATE conversations SET updated_at = datetime('now') WHERE id = ?`, conversationId);
    if (actorId) {
      const conv = withRole(get(`${CONVERSATION_SQL} WHERE c.id = ?`, conversationId), actorId);
      if (conv) markRead(conv, id);
    }
    return id;
  });
}

export const messagesAfter = (conversationId, afterId = 0) =>
  all('SELECT id, sender_id, order_id, request_id, body, created_at FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id', conversationId, afterId);

const UNREAD = `
  (m.sender_id IS NULL OR m.sender_id != :uid) AND (
    (c.customer_id = :uid AND m.id > c.customer_read_id) OR
    (p.user_id = :uid AND m.id > c.provider_read_id))`;

export function unreadCount(userId) {
  return get(
    `SELECT COUNT(*) AS n FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       JOIN providers p ON p.id = c.provider_id
      WHERE ${UNREAD}`,
    { uid: userId },
  ).n;
}

export function listConversations(userId) {
  return all(
    `SELECT c.id, c.updated_at, c.customer_id, p.user_id AS provider_user_id,
            p.display_name AS provider_name, u.name AS customer_name,
            (SELECT body FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_body,
            (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND ${UNREAD}) AS unread
       FROM conversations c
       JOIN providers p ON p.id = c.provider_id
       JOIN users u ON u.id = c.customer_id
      WHERE (c.customer_id = :uid OR p.user_id = :uid)
        AND EXISTS (SELECT 1 FROM messages WHERE conversation_id = c.id)
      ORDER BY c.updated_at DESC, c.id DESC`,
    { uid: userId },
  ).map((c) => ({ ...c, otherName: c.customer_id === userId ? c.provider_name : c.customer_name }));
}
