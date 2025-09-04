# Service to bridge Ruby and Python for ConstructionActivityMapper
class PythonBridgeService
  def initialize
    @python_executable = find_python_executable
    @timeout = 30.seconds
  end

  def execute_python_script(script_content)
    # Write script to temporary file
    temp_file = Tempfile.new(['actiloc_script', '.py'])
    temp_file.write(script_content)
    temp_file.close

    # Execute Python script
    begin
      result = execute_with_timeout("#{@python_executable} #{temp_file.path}")
      return result
    ensure
      temp_file.unlink
    end
  end

  def test_connection
    test_script = <<~PYTHON
      import sys
      sys.path.append('#{Rails.root.join("../engines")}')
      
      try:
          from actiloc import ConstructionActivityMapper
          print("SUCCESS: ConstructionActivityMapper imported successfully")
      except ImportError as e:
          print(f"ERROR: Could not import ConstructionActivityMapper: {e}")
      except Exception as e:
          print(f"ERROR: Unexpected error: {e}")
    PYTHON

    execute_python_script(test_script)
  end

  private

  def find_python_executable
    # Try different Python executable names
    ['python3', 'python'].each do |executable|
      if system("which #{executable} > /dev/null 2>&1")
        return executable
      end
    end
    
    raise "Python executable not found"
  end

  def execute_with_timeout(command)
    begin
      result = Timeout.timeout(@timeout) do
        `#{command} 2>&1`
      end
      
      if $?.exitstatus != 0
        raise "Python script execution failed: #{result}"
      end
      
      result.strip
    rescue Timeout::Error
      raise "Python script execution timed out after #{@timeout} seconds"
    end
  end
end
