import React from "react";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { Text, type ColorValue } from "react-native";
import { useConn } from "../../lib/conn";
import { C } from "../../lib/theme";
const icon = (g: string) => ({ color }: { color: ColorValue }) => <Text style={{ color, fontSize: 18 }}>{g}</Text>;
export default function TabsLayout() {
  const c = useConn();
  if (c.ready && !c.tok && !c.demo) return <Redirect href="/pair" />;
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.lime, tabBarInactiveTintColor: C.text3,
      tabBarStyle: { backgroundColor: C.bg, borderTopColor: C.line }, sceneStyle: { backgroundColor: C.bg } }}>
      <Tabs.Screen name="index" options={{ title: "Markets", tabBarIcon: icon("◉") }} />
      <Tabs.Screen name="trades" options={{ title: "Trades", tabBarIcon: icon("≡") }} />
      <Tabs.Screen name="stats" options={{ title: "Stats", tabBarIcon: icon("▤") }} />
      <Tabs.Screen name="bot" options={{ title: "Bot", tabBarIcon: icon("⏻") }} />
    </Tabs>
  );
}
