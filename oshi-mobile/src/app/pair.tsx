// Pair once with the bot's PIN. The PIN is sent once over https and never stored; the phone keeps only a 30-day key in the Keychain.
import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Btn, Card, Label } from "../components/ui";
import { useConn } from "../lib/conn";
import { C, R, T } from "../lib/theme";

const inp = { backgroundColor: C.s2, color: C.text, borderRadius: R.inner, height: 52, paddingHorizontal: 14, fontSize: 17, borderWidth: 1, borderColor: C.line } as const;
export default function Pair() {
  const c = useConn(), ins = useSafeAreaInsets();
  const [url, setUrl] = useState(c.base), [pin, setPin] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setErr(null);
    try { await c.pair(url, pin); setPin(""); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); router.replace("/"); }
    catch (e: any) { setErr(e.message); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}); }
    finally { setBusy(false); }
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ flex: 1, padding: 16, paddingTop: ins.top + 32, gap: 16 }}>
        <Text style={[T.big, { color: C.lime }]}>Oshi</Text>
        <Text style={T.sub}>Connect this phone to your bot. You need Oshi 6.1 or newer on the worker.</Text>
        <Card style={{ gap: 12 }}>
          <Label>Bot address</Label>
          <TextInput value={url} onChangeText={setUrl} placeholder="https://name.you.workers.dev" placeholderTextColor={C.text3} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={inp} accessibilityLabel="Bot address" />
          <Label>PIN</Label>
          <TextInput value={pin} onChangeText={setPin} placeholder="Your bot's PIN" placeholderTextColor={C.text3} secureTextEntry keyboardType="number-pad" textContentType="password" style={inp} onSubmitEditing={go} accessibilityLabel="PIN" />
          {err ? <Text style={[T.sub, { color: C.down }]}>{err}</Text> : null}
          <Btn title={busy ? "Pairing…" : "Pair"} onPress={go} disabled={busy || !url || pin.length < 6} />
        </Card>
        <Text style={T.tiny}>THE PIN ISN'T SAVED. THE PHONE KEEPS A 30-DAY KEY THAT CAN ONLY READ YOUR BOT. 5 WRONG PINS LOCK PAIRING FOR 15 MIN.</Text>
        <Btn kind="ghost" title="Look around with demo data" onPress={() => { c.setDemo(true); router.replace("/"); }} />
      </View>
    </KeyboardAvoidingView>
  );
}
