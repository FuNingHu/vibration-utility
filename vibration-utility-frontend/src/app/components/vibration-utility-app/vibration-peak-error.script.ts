import { CONSTANT_SPEED_SAMPLES, displayIntervalSeconds, SAMPLING_TIME_SECONDS, SPEED_EPSILON_SQ, WAIT_SECONDS } from './constant';

export function vibrationPeakErrorScript(runForNumMin: number, xmlrpcUrl: string, displayHz: number): string {
    const displayInterval = displayIntervalSeconds(displayHz);
    return `###### Operators for 6d vectors #######
def subtract_6d(a, b):
  ret = [0,0,0,0,0,0]
  i = 0
  while (i < 6):
    ret[i] = a[i] - b[i]
    i = i + 1
  end
  return ret  
end

def subtract_3d(a, b):
  ret = [0,0,0]
  i = 0
  while (i < 3):
    ret[i] = a[i] - b[i]
    i = i + 1
  end
  return ret  
end

def divide_6d_with_scalar(a, b):
  ret = [0,0,0,0,0,0]
  i = 0
  while (i < 6):
    ret[i] = a[i] / b
    i = i + 1
  end
  return ret
end

def divide_6d_entrywise_with_6d(a, b):
  ret = [0,0,0,0,0,0]
  i = 0
  while (i < 6):
    ret[i] = a[i] / b[i]
    i = i + 1
  end
  return ret
end


###### Error calculation #######
global pos_err = [0,0,0,0,0,0]
#global spd_JE_err = [0,0,0,0,0,0]
#global spd_ME_err = [0,0,0,0,0,0]
#global acc_data = [0,0,0]

def get_joint_position_error():
  actual = get_actual_joint_positions()
  target = get_target_joint_positions()
  pos_err = subtract_6d(actual, target)
end

#def get_ME_joint_speed_error():
#  actual = get_actual_joint_speeds()
#  target = get_target_joint_speeds()
#  spd_ME_err = subtract_6d(actual, target)
#end

global sampling_time = ${SAMPLING_TIME_SECONDS}
global last_pos_err = [0,0,0,0,0,0]

def get_JE_errors():
  pos_act = get_actual_joint_positions()
  pos_tgt = get_target_joint_positions()
  pos_err = subtract_6d(pos_act, pos_tgt)
  diff_pos_err = subtract_6d(pos_err, last_pos_err)
  last_pos_err = pos_err
  spd_JE_err = divide_6d_with_scalar(diff_pos_err, sampling_time)
end

def get_acc_data():
  acc_data = get_tool_accelerometer_reading()
end


###### Calculate peak-peak errors ######
global pos_direction = [0,0,0,0,0,0]
global pos_start = [0,0,0,0,0,0]
global pos_last = [0,0,0,0,0,0]
global pos_peak_max = [0,0,0,0,0,0]

#global spd_ME_direction = [0,0,0,0,0,0]
#global spd_ME_start = [0,0,0,0,0,0]
#global spd_ME_last = [0,0,0,0,0,0]
#global spd_ME_peak_max = [0,0,0,0,0,0]

#global spd_JE_direction = [0,0,0,0,0,0]
#global spd_JE_start = [0,0,0,0,0,0]
#global spd_JE_last = [0,0,0,0,0,0]
#global spd_JE_peak_max = [0,0,0,0,0,0]

#global acc_max = [0,0,0,0]


def get_position_peak_errors():
  get_joint_position_error()
  i = 0
  while (i < 6):
    if (update_data_for_joint[i]):
      update_errors(1, i)
    end
    i = i + 1
  end
end

def get_JE_speed_peak_errors():
  get_JE_errors()
  i = 0
  while (i < 6):
    if (update_data_for_joint[i]):
      update_errors(2, i)
    end
    i = i + 1
  end
end

def get_JE_pos_and_speed_peak_errors():
  get_JE_errors()
  i = 0
  while (i < 6):
    if (update_data_for_joint[i]):
      update_errors(1, i)
      update_errors(2, i)
    end
    i = i + 1
  end
end

#def get_ME_speed_peak_errors():
#  get_ME_joint_speed_error()
#  i = 0
#  while (i < 6):
#    if (update_data_for_joint[i]):
#      update_errors(3, i)
#    end
#    i = i + 1
#  end
#end

#def get_accelerometer_max():
#  get_acc_data()
#  i = 0
#  while (i < 3):
#    sync()
#    if (acc_data[i] > acc_max[i]):
#      acc_max[i] = acc_data[i]
#    end
#  end
#  sync()
#  acc_norm = norm(acc_data)
#  sync()
#  if (acc_norm > acc_max[3]):
#    acc_max[3] = acc_norm
#  end
#  sync()
#end

global spd_epsilon_sq = ${SPEED_EPSILON_SQ}
global spd_start = [0,0,0,0,0,0]
global samples_at_const_spd = [0,0,0,0,0,0]
global update_data_for_joint = [False,False,False,False,False,False]

def is_speed_constant():
  spd_tgt = get_target_joint_speeds()
  spd_diff = subtract_6d(spd_start, spd_tgt)
  i = 0
  while (i < 6):
    if (spd_diff[i]*spd_diff[i] > spd_epsilon_sq):
      # Speed difference to high to be considered constant
      spd_start[i] = spd_tgt[i]
      samples_at_const_spd[i] = 0
    else:
      # Speed considered constant
      samples_at_const_spd[i] = samples_at_const_spd[i] + 1
    end
    if (samples_at_const_spd[i] > ${CONSTANT_SPEED_SAMPLES}):
      update_data_for_joint[i] = True
    else:
      update_data_for_joint[i] = False
      pos_start[i] = 0
    end
    i = i + 1
  end

end

global temp_min = [100,100,100,100,100,100]
global temp_max = [-100,-100,-100,-100,-100,-100]

def get_temperatures():
  i = 0
  while (i < 6):
    temp = get_joint_temp(i)
    if (update_data_for_joint[i]):
      if (temp < temp_min[i]):
        temp_min[i] = temp
      end
      if (temp > temp_max[i]):
        temp_max[i] = temp
      end
    end
    i = i + 1
  end
end

def update_errors(type, i):
  ## Copy values ##
  err_act = 0
  err_last = 0
  err_dir = 0
  err_start = 0
  err_max = 0
  if (type == 1):
    # evaluate position
    err_act = pos_err[i]
    err_last = pos_last[i]
    err_dir = pos_direction[i]
    err_start = pos_start[i]
    err_max = pos_peak_max[i]
#  elif (type == 2):
#    # evaluate speed seen by JE
#    err_act = spd_JE_err[i]
#    err_last = spd_JE_last[i]
#    err_dir = spd_JE_direction[i]
#    err_start = spd_JE_start[i]
#    err_max = spd_JE_peak_max[i]
#  elif (type == 3):
#    # evaluate speed seen by ME
#    err_act = spd_ME_err[i]
#    err_last = spd_ME_last[i]
#    err_dir = spd_ME_direction[i]
#    err_start = spd_ME_start[i]
#    err_max = spd_ME_peak_max[i]
  end
  
  ## Update copy variables ##
  if (err_start == 0):
    # Initial measurement
    err_start = err_act
    err_last = err_act
  elif (err_dir == 0):
    # Second measurement
    if (err_act < err_last):
      err_dir = -1
    elif (err_act > err_last):
      err_dir = 1
    end
  end

  if ((err_dir == 1) and (err_last < err_act)) or ((err_dir == -1) and (err_last > err_act)):
    # Still moving in the same direction
    err_last = err_act
  elif ((err_dir == -1) and (err_last < err_act)) or ((err_dir == 1) and (err_last > err_act)):
    # Changed direction
    pos_peak = err_act - err_start
    if (pos_peak < 0):
      pos_peak = pos_peak * (-1)
    end
    if (pos_peak > err_max):
      err_max = pos_peak
    end
    # Update direction, start and last to search for new peak value
    err_dir = err_dir * (-1)
    err_start = err_act
    err_last = err_act
  end

  ## Update original variables ##
  if (type == 1):
    # evaluate position
    pos_last[i] = err_last
    pos_direction[i] = err_dir
    pos_start[i] = err_start
    pos_peak_max[i] = err_max
#  elif (type == 2):
#    # evaluate speed seen by JE
#    spd_JE_last[i] = err_last
#    spd_JE_direction[i] = err_dir
#    spd_JE_start[i] = err_start
#    spd_JE_peak_max[i] = err_max
#  elif (type == 3):
#    # evaluate speed seen by ME
#    spd_ME_err[i] = err_act
#    spd_ME_last[i] = err_last
#    spd_ME_direction[i] = err_dir
#    spd_ME_start[i] = err_start
#    spd_ME_peak_max[i] = err_max
  end 
end





###### Sidebar measurements ########

global pos_peak_urad = [0,0,0,0,0,0]
#global spd_peak_mradps = [0,0,0,0,0,0]

def measurement_row(i):
  row = str_cat("", i)
  row = str_cat(row, ",")
  row = str_cat(row, floor(pos_peak_urad[i]))
  row = str_cat(row, ",")
  row = str_cat(row, floor(temp_min[i]))
  row = str_cat(row, ",")
  row = str_cat(row, floor(temp_max[i]))
  return row
end

def publish_measurements():
  msg = str_cat(time_in_s, "|")
  i = 0
  while (i < 6):
    sync()
    pos_peak_urad[i] = pos_peak_max[i]*1000000
    if (i > 0):
      msg = str_cat(msg, ";")
    end
    msg = str_cat(msg, measurement_row(i))
    i = i + 1
  end
  xmlrpc_handle.update_measurements(msg)
end




##### Threads ######
global run_for_num_min = ${runForNumMin}
global has_run_for_min = 0
global time_in_s=0
thread Thread_a():
  while (True):
    sleep(${displayInterval})
    global time_in_s = time_in_s + ${displayInterval}
    publish_measurements()
  end
end

thread Thread_b():
  while (True):
    is_speed_constant()
    get_temperatures()
    get_position_peak_errors()
#    get_JE_pos_and_speed_peak_errors()
    sync()
#    get_ME_speed_peak_errors()
#    get_accelerometer_max()
#    sync()
#    sleep(sampling_time)
  end
end

thread Thread_1():
  while (True):
    if (has_run_for_min >= run_for_num_min):
      stopj(2)
      halt
    end
    sleep(${WAIT_SECONDS})
    global has_run_for_min = has_run_for_min + 1
  end
end

#global time_spent_ms = 0
#thread Thread_c():
#  while (True):
#    sleep(0.01)
#    time_spent_ms = time_spent_ms + 1
#  end
#end



###### Initialize ######
global xmlrpc_handle = rpc_factory("xmlrpc","${xmlrpcUrl}")
threadId_Thread_a = run Thread_a()
threadId_Thread_b = run Thread_b()
threadId_Thread_1 = run Thread_1()
#threadId_Thread_c = run Thread_c()
`;
}
