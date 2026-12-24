"""Verificações isoladas, sem dependências, da Central Jeri Rota."""
from html.parser import HTMLParser
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]

class InspectHTML(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        if "id" in attr:
            self.ids.append(attr["id"])

class CentralVisualTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (ROOT / "atendimento.html").read_text(encoding="utf-8")
        cls.js = (ROOT / "atendimento.js").read_text(encoding="utf-8")
        cls.css = (ROOT / "atendimento-whatsapp.css").read_text(encoding="utf-8")
        cls.parser = InspectHTML()
        cls.parser.feed(cls.html)

    def test_no_duplicate_html_ids(self):
        self.assertEqual(len(cls_ids := self.parser.ids), len(set(cls_ids)))

    def test_all_js_referenced_ids_exist(self):
        refs = set(re.findall(r"\$\('([A-Za-z0-9_-]+)'\)", self.js))
        self.assertEqual(set(), refs - set(self.parser.ids))

    def test_critical_actions_remain(self):
        expected = {"railConversations", "railAlerts", "newConversation",
            "newConversationDialog", "newConversationNumber", "showAlerts", "pushSettings",
            "pushToggle", "pushTest", "search", "reload", "leads", "centralShell",
            "mobileBack", "chatAvatar", "title", "mobileModeLabel", "chatActions",
            "mobileChatOptions", "take", "release", "advancedHeader",
            "messages", "attachmentMenu", "attachmentOptions", "advancedShortcut",
            "message", "send", "mic", "pdf", "audioFile", "sendAudio", "cancelAudio",
            "confirmVoucher", "cancelVoucher", "voucherPreview", "audioPreview",
            "advancedTools", "phone", "openPhone", "templateName", "sendTemplate",
            "consent", "status"}
        self.assertEqual(set(), expected - set(self.parser.ids))

    def test_assets_and_css_balance(self):
        self.assertIn("atendimento-whatsapp.css?v=20261224-inbox-pages-1", self.html)
        self.assertIn("atendimento.js?v=20261224-central-release-1", self.html)
        self.assertEqual(self.css.count("{"), self.css.count("}"))

    def test_copy_phone_is_available_and_does_not_send_messages(self):
        self.assertIn("copyClientPhone", self.parser.ids)
        self.assertIn("copyClientPhoneLabel", self.parser.ids)
        self.assertIn("copyClientPhoneFeedback", self.parser.ids)
        self.assertIn("navigator.clipboard.writeText(phone)", self.js)
        self.assertIn("document.execCommand('copy')", self.js)
        self.assertIn("validPhone(phone)", self.js)
        self.assertIn("copyPhoneButton.addEventListener('click'", self.js)
        self.assertIn("syncCopyClientPhone()", self.js)
        self.assertIn("copy-client-phone", self.css)
        self.assertIn('atendimento.js?v=20261224-central-release-1', self.html)

    def test_selectable_whatsapp_templates(self):
        for name in ("templateSelect", "templateName", "templateManualRow", "templateHelp", "sendTemplate", "consent"):
            self.assertIn(name, self.parser.ids)
        self.assertIn("/central/modelos-disponiveis", self.js)
        self.assertIn("loadTemplateOptions()", self.js)
        self.assertIn("modelPickerMode === 'ready'", self.js)
        self.assertIn("CENTRAL_TEMPLATE_NAMES", self.js)
        self.assertIn("/central/modelos", self.js)
        self.assertIn('atendimento.js?v=20261224-central-release-1', self.html)
        self.assertIn('atendimento-whatsapp.css?v=20261224-inbox-pages-1', self.html)

    def test_composer_remains_visible_after_advanced_options_close(self):
        self.assertIn("window.visualViewport?.addEventListener('resize', resizeChatMessageField)", self.js)
        self.assertIn("composer.scrollTop = 0", self.js)
        self.assertIn("details.closest('.composer').scrollTop = 0", self.js)
        self.assertIn("Math.min(isMobile ? 210 : 292", self.js)
        self.assertIn("#centralShell .composer:not(:has(#advancedTools[open]))", self.css)
        self.assertIn("overflow-y:visible", self.css)
        self.assertIn("grid-template-rows:max-content", self.css)
        self.assertIn("max-height:min(292px,43dvh)", self.css)
        self.assertIn("atendimento.js?v=20261224-central-release-1", self.html)

    def test_multiline_message_field_expands_and_resets(self):
        self.assertIn('id="message" rows="1"', self.html)
        self.assertIn("function resizeChatMessageField()", self.js)
        self.assertIn("chatMessageField.addEventListener('input', resizeChatMessageField)", self.js)
        self.assertIn("window.addEventListener('resize', resizeChatMessageField)", self.js)
        self.assertIn("chatMessageField.scrollHeight", self.js)
        self.assertIn("chatMessageField.style.overflowY", self.js)
        self.assertIn("resizeChatMessageField();", self.js)
        self.assertIn("align-items:flex-end", self.css)
        self.assertIn("max-height:min(200px,30dvh)", self.css)
        self.assertIn("if (event.key === 'Enter' && !event.shiftKey", self.js)
        self.assertIn("atendimento.js?v=20261224-central-release-1", self.html)

    def test_conversations_sorted_by_latest_activity_not_waiting_priority(self):
        self.assertIn("conversationActivityTime(lead)", self.js)
        self.assertIn("lead.ultima_previa_em, lead.ultima_mensagem_em", self.js)
        self.assertIn("conversationActivityTime(b) - conversationActivityTime(a)", self.js)
        self.assertNotIn("a.aguardando ? -1 : 1", self.js)
        self.assertIn("root.scrollTop = previousScroll <= 12 ? 0 : previousScroll", self.js)
        self.assertIn("atendimento.js?v=20261224-central-release-1", self.html)

    def test_unread_badges_and_explicit_read_receipt(self):
        self.assertIn("Number(l.nao_lidas || 0)", self.js)
        self.assertIn("inbox-unread-count", self.js)
        self.assertIn("inbox-unread-count", self.css)
        self.assertIn("conversationActivityTime(b) - conversationActivityTime(a)", self.js)
        self.assertIn("isChatVisible()", self.js)
        self.assertIn("document.visibilityState === 'visible'", self.js)
        self.assertIn("'/lida'", self.js)
        self.assertIn("mensagem_id:last.id", self.js)
        self.assertIn("readRequests.get(phone) === last.id", self.js)
        self.assertIn("atendimento.js?v=20261224-central-release-1", self.html)

    def test_whatsapp_window_status_is_informational_only(self):
        self.assertIn('id="windowCountdown"', self.html)
        self.assertIn('function updateWindowCountdown()', self.js)
        self.assertIn("setInterval(updateWindowCountdown, 60000)", self.js)
        self.assertIn("data.janela_aberta", self.js)
        self.assertIn("m.papel === 'user'", self.js)
        self.assertIn("lastInboundAt + 24 * 60 * 60 * 1000", self.js)
        self.assertIn("windowOpen = Boolean(data.janela_aberta)", self.js)
        self.assertIn("!windowOpen || Boolean(recorder)", self.js)
        self.assertIn("windowCountdown.warning", self.css)
        self.assertIn("windowCountdown.closed", self.css)
        self.assertIn("atendimento.js?v=20261224-central-release-1", self.html)

    def test_unread_count_on_preview_and_unread_filter(self):
        self.assertIn('data-filter="unread"', self.html)
        self.assertIn("inboxFilter === 'unread'", self.js)
        self.assertIn("inbox-lead-preview-row", self.js)
        self.assertIn("previewRow.append(counter)", self.js)
        self.assertIn("inbox-lead-preview-row .inbox-unread-count", self.css)
        self.assertIn("unreadConversations", self.js)
        self.assertIn("atendimento.js?v=20261224-central-release-1", self.html)

    def test_delivery_status_never_claims_meta_acceptance_as_delivery(self):
        self.assertIn("Aceito pela Meta · entrega não confirmada",self.js)
        self.assertIn("Não entregue",self.js)
        self.assertIn("status_entrega",self.js)
        self.assertIn("erro_entrega_codigo",self.js)
        self.assertIn("jr-delivery-status",self.js)
        self.assertIn("atendimento.js?v=20261224-central-release-1",self.html)

    def test_sticker_preview_is_secure_and_optional(self):
        self.assertIn("function fetchSticker(phone, messageId)",self.js)
        self.assertIn("'/figurinhas/'",self.js)
        self.assertIn("row.sticker_disponivel",self.js)
        self.assertIn("stickerUrls",self.js)
        self.assertIn("Ver figurinha",self.js)
        self.assertIn("releaseStickerUrls()",self.js)
        self.assertIn("atendimento.js?v=20261224-central-release-1",self.html)

    def test_document_viewer_is_private_and_supports_legacy(self):
        for id in ("documentViewer", "documentViewerTitle", "documentViewerStatus",
                   "documentViewerFrame", "documentOpenLink", "documentDownloadLink",
                   "closeDocumentViewer"):
            self.assertIn(id, self.parser.ids)
        self.assertIn("central-documents.css?v=20261224-1", self.html)
        self.assertIn("'/documentos/'", self.js)
        self.assertIn("documento_disponivel", self.js)
        self.assertIn("URL.revokeObjectURL(documentViewerUrl)", self.js)
        self.assertIn("generation !== documentViewerRequest", self.js)
        self.assertIn("Arquivo não disponível no histórico", self.js)
        self.assertIn("application/octet-stream", self.js)
        self.assertIn('rel="noopener noreferrer"', self.html)

    def test_audio_and_server_actions_preserved(self):
        self.assertIn("fetchIncomingAudio(phone, row.id)", self.js)
        self.assertIn("if (onlyAppend && visibleMessageKeys.length === keys.length) {", self.js)
        for action in ("/central/modo", "/central/audios", "/central/documentos", "/central/modelos"):
            self.assertIn(action, self.js)
        self.assertIn("document.visibilityState === 'visible'", self.js)

    def test_historical_pagination_preserves_live_chat(self):
        self.assertIn("function loadPreviousMessages()", self.js)
        self.assertIn("/anteriores?antes=", self.js)
        self.assertIn("Carregar mensagens anteriores", self.js)
        self.assertIn("previousRoot.scrollHeight - heightBefore", self.js)
        self.assertIn("mergedHistory()", self.js)
        self.assertIn("historyHasMore = recentRows.length >= 100", self.js)
        self.assertIn('central-history-pagination.css?v=20261213-1', self.html)

    def test_quoted_replies_preserve_current_whatsapp_actions(self):
        self.assertIn('id="jrQuoteCompose"', self.html)
        self.assertIn('id="jrQuoteCancel"', self.html)
        self.assertIn('id="jrQuoteComposeText"', self.html)
        self.assertIn('central-quoted-replies.css?v=20261223-stickers-1', self.html)
        quote_css = (ROOT / "central-quoted-replies.css").read_text(encoding="utf-8")
        self.assertIn("#centralShell .jr-quote-compose[hidden]", quote_css)
        self.assertIn("@media(max-width:750px)", quote_css)
        self.assertIn(".jr-quoted-preview", quote_css)
        self.assertEqual(quote_css.count("{"), quote_css.count("}"))
        self.assertIn("function selectReplyTarget(row, phone)", self.js)
        self.assertIn("function locateQuotedMessage(messageId, phone)",self.js)
        self.assertIn("node.dataset.messageId",self.js)
        self.assertIn("quoted.addEventListener('click'",self.js)
        self.assertIn("scrollIntoView({block:'center'",self.js)
        self.assertIn("function clearReplyTarget()", self.js)
        self.assertIn("row.citada_whatsapp_id", self.js)
        self.assertIn("row.citacao?.disponivel", self.js)
        self.assertIn("resposta_para_id:quoted", self.js)
        self.assertIn("clearReplyTarget();", self.js)
        self.assertIn("Mensagem original não disponível no histórico", self.js)
        self.assertIn("fetchIncomingAudio(phone, row.id)", self.js)
        self.assertIn("'/central/mensagens'", self.js)

    def test_contact_photo_editor_and_authenticated_avatar(self):
        required = {"editContact", "contactEditor", "contactEditorForm",
                    "contactEditorPhoto", "contactEditorInitials", "contactPhotoFile",
                    "removeContactPhoto", "contactNameField", "saveContactEdit",
                    "cancelContactEdit", "closeContactEditor", "contactEditorStatus"}
        self.assertEqual(set(), required - set(self.parser.ids))
        self.assertIn("/central/contatos/", self.js)
        self.assertIn("getSession()", self.js)
        self.assertIn("imageFileToJpeg(file)", self.js)
        self.assertIn("discardContactPhoto(phone)", self.js)
        self.assertIn("getContactPhoto(phone, revision)", self.js)
        self.assertIn("classList.add('has-contact-photo')", self.js)
        self.assertIn("data:image/jpeg;base64,", self.js)
        self.assertIn("20261224-inbox-pages-1", self.html)
        # Não é seguro enviar fotos de clientes a hosts públicos.
        self.assertNotIn("storage/v1/object/public", self.js)

    def test_meta_ads_filter_and_badge(self):
        self.assertIn('data-filter="meta-ads"', self.html)
        self.assertIn("lead.origem_campanha === 'meta_click_to_whatsapp'", self.js)
        self.assertIn("inboxFilter === 'meta-ads' && isMetaAds(l)", self.js)
        self.assertIn("if (isMetaAds(l))", self.js)
        self.assertIn("origin.textContent = 'Meta Ads'", self.js)
        self.assertIn(".inbox-ad-origin", self.css)

    def test_inbox_pagination_controls_and_global_search(self):
        self.assertIn("loadMoreConversations", self.parser.ids)
        self.assertIn("conversationPageStatus", self.parser.ids)
        self.assertIn("/central/conversas/paginadas?", self.js)
        self.assertIn("params.set('busca', search)", self.js)
        self.assertIn("params.set('apos_id', cursor.id)", self.js)
        self.assertIn("params.set('antes_em', cursor.ultima_mensagem_em)", self.js)
        self.assertIn("generation !== inboxGeneration", self.js)
        self.assertIn("Carregue mais para continuar", self.js)
        self.assertIn(".inbox-pagination button", self.css)

    def test_new_conversation_and_menus(self):
        self.assertIn("newChatDialog.showModal()", self.js)
        self.assertIn("toggleAdvancedTools()", self.js)
        self.assertIn("settings.open = !settings.open", self.js)

if __name__ == "__main__":
    unittest.main()
