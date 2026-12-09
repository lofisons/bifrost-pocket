// 1.4 · A box of words and mentions: the UI SDK's token input and trigger
// menu, drawn by ui.css (the text as a field's, a mention as a tag in it, its
// kind engraved before its name; `@` opens the menu's list of what can be
// mentioned). Re-exported here so an app takes every interface part from
// lofisounds.
export { TokenInput, TokenInputEditor, TokenInputToken, TokenInputTokenRemove, createTokenInputController, type TokenInputController, type TokenInputValue } from "@ui-sdk/react/token-input";
export { TriggerMenu, TriggerMenuContent, TriggerMenuEmpty, TriggerMenuGroup, TriggerMenuGroupLabel, TriggerMenuItem, TriggerMenuList, TriggerMenuStatus } from "@ui-sdk/react/trigger-menu";
