import subprocess
import sys
import ctypes

def is_admin():
    try:
        return ctypes.windll.shell32.IsUserAnAdmin()
    except:
        return False

def run_command(command):
    try:
        result = subprocess.run(command, capture_output=True, text=True, shell=True)
        return result
    except Exception as e:
        return str(e)

def check_status():
    print("\n--- MQTT Mosquitto Status ---")
    result = run_command("sc query mosquitto")
    if result.returncode == 0:
        if "RUNNING" in result.stdout:
            print("Status: RUNNING ✅")
        elif "STOPPED" in result.stdout:
            print("Status: STOPPED ⏹️")
        else:
            print(f"Status: UNKNOWN (Service found but state unclear)")
            print(result.stdout)
    else:
        print("Status: NOT FOUND ❌ (Service 'mosquitto' not installed or accessible)")
        print("Note: Ensure Mosquitto is installed and added to Windows Services.")

def start_mqtt():
    print("\n--- Starting MQTT Mosquitto ---")
    result = run_command("net start mosquitto")
    if result.returncode == 0:
        print("Success: MQTT Mosquitto started successfully. 🚀")
    else:
        if "The requested service has already been started" in result.stderr:
             print("Info: Service is already running.")
        else:
            print(f"Error: Failed to start service.\n{result.stderr}")

def stop_mqtt():
    print("\n--- Stopping MQTT Mosquitto ---")
    result = run_command("net stop mosquitto")
    if result.returncode == 0:
        print("Success: MQTT Mosquitto stopped successfully. 🛑")
    else:
        if "The service has not been started" in result.stderr:
             print("Info: Service is already stopped.")
        else:
            print(f"Error: Failed to stop service.\n{result.stderr}")

def main():
    while True:
        print("\n=== MQTT Mosquitto Manager (Administrator Mode) ===")
        print("1. Check Status")
        print("2. Start Mosquitto")
        print("3. Stop Mosquitto")
        print("4. Exit")
        
        choice = input("Enter choice (1-4): ")
        
        if choice == '1':
            check_status()
        elif choice == '2':
            start_mqtt()
        elif choice == '3':
            stop_mqtt()
        elif choice == '4':
            print("Exiting...")
            break
        else:
            print("Invalid choice. Please try again.")

if __name__ == "__main__":
    if is_admin():
        main()
    else:
        # Re-run the program with admin rights
        print("Requesting administrator privileges...")
        try:
            ctypes.windll.shell32.ShellExecuteW(None, "runas", sys.executable, " ".join(sys.argv), None, 1)
        except Exception as e:
            print(f"Error requesting admin rights: {e}")
            input("Press Enter to exit...")
