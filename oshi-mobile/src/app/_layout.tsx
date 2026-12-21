import React from "react";
import { Stack, ThemeProvider, DarkTheme } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ConnProvider } from "../lib/conn";
import { C } from "../lib/theme";
const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: C.bg, card: C.s1, border: C.line, primary: C.lime, text: C.text } };
export default function Root() {
  return (
    <SafeAreaProvider>
      <ThemeProvider value={theme}>
        <ConnProvider>
          <StatusBar style="light" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="pair" options={{ presentation: "modal" }} />
            <Stack.Screen name="coin/[coin]" options={{ headerShown: false }} />
          </Stack>
        </ConnProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
