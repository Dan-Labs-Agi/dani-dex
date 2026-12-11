---
name: account-signup
description: Create an account or email inbox when the user asks. Start with AgentMail for email unless the user names a provider.
---

# Create an account

1. Use the provider the user names. For email with no named provider, use AgentMail. It needs no phone number.
2. For an AgentMail inbox, use the connected `agentmail` MCP tools. They create inboxes under an existing account and do not create an AgentMail login. When you need to create an account, or the tools are not connected, open [AgentMail](https://www.agentmail.to) in `openbot_browser` and follow the signup flow. Do not create a Vault login for an inbox that has no separate password.
3. Save new login credentials immediately with `openbot_browser.save_vault_item` and `kind=login`. For a new password, inspect the signup page, then save the password for the signup website and new username before you fill it. Get its `loginId` with `openbot_browser.list_logins` and pass it to `openbot_browser.submit_secret` with `method=password`. Never put credentials in chat, files, or ordinary browser inputs. If the Vault does not save the password, report the problem without revealing it.
4. When the user asks for Gmail, open [Google signup](https://accounts.google.com/signup) in `openbot_browser`. Proceed only where the flow allows. If Google requires phone verification, a CAPTCHA, or a passkey, stop at that step and call `openbot_browser.request_takeover`. Wait for the result and read a fresh snapshot before you continue. In a routine run, report the step instead of calling for takeover.
5. Verify that the account or inbox exists before you report completion. If the result is not clear, report what you saw. Do not submit again or claim the account exists.
