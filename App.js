import React, { useEffect, useState } from 'react'
import { View, Text } from 'react-native'
import * as Font from 'expo-font'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { NavigationContainer } from '@react-navigation/native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { StoreProvider, useStore } from './src/store'
import { themeFor, themeColors, bgFor, COLORS } from './src/theme'
import { HomeScreen, LibraryScreen, ShuffleScreen, StatsScreen, ProfileScreen } from './src/screens'
import { AddBookScreen, ManualEntryScreen, DetailScreen, ReadingScreen, ReaderScreen } from './src/screens2'

const Tab = createBottomTabNavigator()
const Stack = createNativeStackNavigator()

const ICONS = { Home: '⌂', Library: '▤', Shuffle: '⇄', Stats: '▮', Profile: '○' }

function Tabs() {
  const { state } = useStore()
  const theme = themeFor(state.theme)
  const c = themeColors(theme)
  // Bottom inset: on Android gesture-nav phones the tab bar must sit
  // above the gesture bar, not under it; on notched phones the top
  // inset keeps the tab labels clear of the home indicator.
  const insets = useSafeAreaInsets()
  return (
    <Tab.Navigator
      sceneContainerStyle={{ backgroundColor: bgFor(theme) }}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: { backgroundColor: theme.dark ? '#241c17' : '#FFF6E9', borderTopColor: c.border, height: 56 + insets.bottom, paddingBottom: insets.bottom },
        tabBarActiveTintColor: COLORS.terra,
        tabBarInactiveTintColor: c.muted,
        tabBarLabelStyle: { fontFamily: 'Inter', fontSize: 11 },
        tabBarIcon: ({ color }) => <Text style={{ fontSize: 22, color }}>{ICONS[route.name] || '•'}</Text>,
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Library" component={LibraryScreen} options={{ tabBarLabel: 'My Library' }} />
      <Tab.Screen name="Shuffle" component={ShuffleScreen} />
      <Tab.Screen name="Stats" component={StatsScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  )
}

function Root() {
  const { state } = useStore()
  const theme = themeFor(state.theme)
  return (
    <>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: bgFor(theme) } }}>
          <Stack.Screen name="Tabs" component={Tabs} />
          <Stack.Screen name="AddBook" component={AddBookScreen} />
          <Stack.Screen name="ManualEntry" component={ManualEntryScreen} />
          <Stack.Screen name="Detail" component={DetailScreen} />
          <Stack.Screen name="Reading" component={ReadingScreen} />
          <Stack.Screen name="Reader" component={ReaderScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </>
  )
}

export default function App() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    Font.loadAsync({
      Playfair: require('./src/assets/fonts/PlayfairDisplay.ttf'),
      Inter: require('./src/assets/fonts/Inter.ttf'),
    }).catch(() => {}).finally(() => setReady(true))
  }, [])
  if (!ready) return <View style={{ flex: 1, backgroundColor: '#FFF6E9', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 18 }}>ShelfStory…</Text></View>
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Root />
      </StoreProvider>
    </SafeAreaProvider>
  )
}
