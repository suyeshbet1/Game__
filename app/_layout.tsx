import { Drawer } from 'expo-router/drawer'
import CustomDrawerContent from './components/CustomDrawerContent'
import { Dimensions } from 'react-native'
import { Stack } from 'expo-router'

const drawerWidth = Math.round(Dimensions.get('window').width * 0.75)

export default function RootLayout() {
  return (
    // <Drawer
    //   screenOptions={{ headerShown: false, drawerStyle: { width: drawerWidth } }}
    //   drawerContent={(props) => <CustomDrawerContent {...props} />}
    // >
    //   {/* Nest a Stack inside the Drawer so screens push/pop on a stack.
    //       This preserves Android back-button behavior and proper navigation history. */}
    //   <Stack screenOptions={{ headerShown: false }} />
    // </Drawer>
     <Stack screenOptions={{ headerShown: false }} />
  )
}
